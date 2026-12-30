import {
  createFolder, findOrCreateFolder, folderExists, highestTake, leadingNumber, listFiles, listFolders, renderName,
  sendUpload, startUpload, withoutNumber,
} from './drive';
import { NeedsSignIn, validToken } from './google';
import { extensionFor, type Take } from './media';
import { getScript, loadSettings, openDb, UPLOADS, type Script } from './storage';

/**
 * Upload queue for Google Drive. A take is written to IndexedDB first, so it
 * survives the app closing, losing signal, or leaving for Google sign-in, and
 * is uploaded in resumable chunks. Jobs run one at a time so take numbers
 * can't collide.
 */

export type JobStatus = 'queued' | 'uploading' | 'needs-auth' | 'needs-folder' | 'error' | 'done';

export interface UploadJob {
  id: string;
  scriptId: string;
  blob?: Blob; // dropped once uploaded
  mime: string;
  size: number;
  createdAt: number;
  status: JobStatus;
  sent: number;
  error?: string;
  sessionUrl?: string;
  /** Drive path it's going to / went to, for display. */
  target?: string;
  fileName?: string;
  link?: string;
}

type Listener = (jobs: UploadJob[]) => void;
const listeners = new Set<Listener>();
let jobs: UploadJob[] = [];
let running = false;
let loaded = false;

async function store(job: UploadJob): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const t = db.transaction(UPLOADS, 'readwrite');
    t.objectStore(UPLOADS).put(job);
    t.oncomplete = () => { db.close(); resolve(); };
    t.onerror = () => { db.close(); reject(t.error); };
  });
}

async function removeStored(id: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve) => {
    const t = db.transaction(UPLOADS, 'readwrite');
    t.objectStore(UPLOADS).delete(id);
    t.oncomplete = () => { db.close(); resolve(); };
    t.onerror = () => { db.close(); resolve(); };
  });
}

async function loadAll(): Promise<UploadJob[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const t = db.transaction(UPLOADS, 'readonly');
    const req = t.objectStore(UPLOADS).getAll();
    t.oncomplete = () => { db.close(); resolve((req.result as UploadJob[]).sort((a, b) => b.createdAt - a.createdAt)); };
    t.onerror = () => { db.close(); reject(t.error); };
  });
}

function emit(): void {
  const snapshot = [...jobs];
  listeners.forEach((l) => l(snapshot));
}

async function update(job: UploadJob, patch: Partial<UploadJob>, persist = true): Promise<UploadJob> {
  const next = { ...job, ...patch };
  jobs = jobs.map((j) => (j.id === job.id ? next : j));
  emit();
  if (persist) await store(next);
  return next;
}

export function subscribeUploads(l: Listener): () => void {
  listeners.add(l);
  l([...jobs]);
  if (!loaded) {
    loaded = true;
    loadAll().then((all) => {
      // Anything that was mid-upload when the app closed resumes.
      jobs = all.map((j) => (j.status === 'uploading' ? { ...j, status: 'queued' as const } : j));
      emit();
      kickUploads();
    }).catch(() => undefined);
  }
  return () => listeners.delete(l);
}

/** Queues a take for Drive. `blob` is the file to send (the mirrored copy, when there is one). */
export async function enqueueTake(take: Take, scriptId: string, blob: Blob = take.blob): Promise<UploadJob> {
  const job: UploadJob = {
    id: crypto.randomUUID?.() ?? String(Date.now()),
    scriptId,
    blob,
    mime: blob.type || take.mime,
    size: blob.size,
    createdAt: Date.now(),
    status: 'queued',
    sent: 0,
  };
  await store(job);
  jobs = [job, ...jobs.filter((j) => j.id !== job.id)];
  emit();
  kickUploads();
  return job;
}

export async function retryUpload(id: string): Promise<void> {
  const job = jobs.find((j) => j.id === id);
  if (job && job.status !== 'done') await update(job, { status: 'queued', error: undefined });
  kickUploads();
}

export async function dismissUpload(id: string): Promise<void> {
  jobs = jobs.filter((j) => j.id !== id);
  emit();
  await removeStored(id);
}

/** Re-queues jobs that were waiting for sign-in or a folder. */
export async function resumeWaiting(): Promise<void> {
  for (const j of jobs) {
    if (j.status === 'needs-auth' || j.status === 'needs-folder') await update(j, { status: 'queued', error: undefined });
  }
  kickUploads();
}

export function kickUploads(): void {
  if (running || !loaded) return;
  running = true;
  (async () => {
    try {
      for (;;) {
        const next = [...jobs].reverse().find((j) => j.status === 'queued'); // oldest first
        if (!next) break;
        const ok = await process(next);
        if (!ok) break; // waiting on sign-in / folder / network: stop the queue
      }
    } finally {
      running = false;
    }
  })();
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', kickUploads);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') kickUploads(); });
}

/** Returns false when the queue should pause (sign-in, folder or network needed). */
async function process(job: UploadJob): Promise<boolean> {
  const cfg = loadSettings().drive;
  if (!cfg.rootId) {
    await update(job, { status: 'needs-folder', error: 'Choose a Google Drive folder in Settings.' });
    return false;
  }
  if (!job.blob) {
    await update(job, { status: 'error', error: 'The video is no longer on this phone.' });
    return true;
  }
  try {
    job = await update(job, { status: 'uploading', error: undefined }, false);
    let resume = Boolean(job.sessionUrl);
    if (!job.sessionUrl) {
      if (!validToken()) throw new NeedsSignIn();
      const { rawId, target, fileName } = await prepareTarget(job, cfg);
      const sessionUrl = await startUpload(fileName, rawId, job.blob!);
      job = await update(job, { sessionUrl, target, fileName });
      resume = false;
    }
    let lastSave = 0;
    const result = await sendUpload(job.sessionUrl!, job.blob!, (sent) => {
      job = { ...job, sent };
      jobs = jobs.map((j) => (j.id === job.id ? job : j));
      emit();
      if (Date.now() - lastSave > 5000) { lastSave = Date.now(); store(job).catch(() => undefined); }
    }, resume);
    if (!result) {
      // The upload session expired (they last a week): start over with a new one.
      await update(job, { status: 'queued', sessionUrl: undefined, sent: 0 });
      return true;
    }
    await update(job, {
      status: 'done', blob: undefined, sent: job.size, sessionUrl: undefined,
      link: result.webViewLink, fileName: result.name,
    });
    return true;
  } catch (err) {
    if (err instanceof NeedsSignIn) {
      await update(job, { status: 'needs-auth', error: 'Reconnect Google Drive to finish uploading.' });
      return false;
    }
    const offline = !navigator.onLine;
    await update(job, {
      status: 'error',
      error: offline ? 'No connection. It will retry when you’re back online.' : (err as Error).message,
    });
    if (offline) {
      // Put it back in line for the 'online' event.
      await update(job, { status: 'queued' });
      return false;
    }
    return true;
  }
}

/** Finds or creates the script's numbered project folder and its subfolders; picks the next take name. */
async function prepareTarget(job: UploadJob, cfg: ReturnType<typeof loadSettings>['drive']) {
  const script = await getScript(job.scriptId);
  const title = script?.title || 'Untitled';
  const series = script?.series;

  let project: { id: string; name: string; number: number } | null = null;
  if (script?.drive && script.drive.rootId === cfg.rootId && await folderExists(script.drive.folderId)) {
    project = { id: script.drive.folderId, name: script.drive.name, number: script.drive.number };
  }
  if (!project) {
    const folders = await listFolders(cfg.rootId);
    const wanted = withoutNumber(renderName(cfg.projectPattern, { num: 0, digits: cfg.digits, series, title }));
    const match = folders.find((f) => leadingNumber(f.name) !== null && withoutNumber(f.name) === wanted);
    if (match) {
      project = { id: match.id, name: match.name, number: leadingNumber(match.name)! };
    } else {
      const highest = folders.reduce((m, f) => Math.max(m, leadingNumber(f.name) ?? 0), 0);
      // The floor lets numbering continue from folders kept somewhere else.
      const number = Math.max(highest + 1, cfg.nextNumber || 0);
      const name = renderName(cfg.projectPattern, { num: number, digits: cfg.digits, series, title });
      const created = await createFolder(name, cfg.rootId);
      project = { id: created.id, name: created.name, number };
    }
    if (script) await rememberProject(script, { folderId: project.id, number: project.number, name: project.name, rootId: cfg.rootId });
  }

  const raw = await findOrCreateFolder(cfg.rawFolder, project.id);
  if (cfg.exportsFolder.trim()) await findOrCreateFolder(cfg.exportsFolder, project.id);

  const parts = { num: project.number, digits: cfg.digits, series, title };
  const existing = (await listFiles(raw.id)).map((f) => f.name);
  const take = highestTake(existing, cfg.clipPattern, parts) + 1;
  const fileName = `${renderName(cfg.clipPattern, { ...parts, take })}.${extensionFor(job.mime)}`;
  return { rawId: raw.id, fileName, target: `${cfg.rootName}/${project.name}/${raw.name}` };
}

async function rememberProject(script: Script, drive: NonNullable<Script['drive']>): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve) => {
    const t = db.transaction('scripts', 'readwrite');
    t.objectStore('scripts').put({ ...script, drive }); // keeps updatedAt: not an edit
    t.oncomplete = () => { db.close(); resolve(); };
    t.onerror = () => { db.close(); resolve(); };
  });
}
