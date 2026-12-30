import { gfetch } from './google';

const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const FOLDER = 'application/vnd.google-apps.folder';
const ALL = 'supportsAllDrives=true&includeItemsFromAllDrives=true';

export interface DriveItem {
  id: string;
  name: string;
}

function q(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

async function json<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let msg = `${res.status}`;
    try { msg = (await res.json()).error?.message ?? msg; } catch { /* not JSON */ }
    throw new Error(`Google Drive: ${msg}`);
  }
  return res.json();
}

async function listAll(query: string, fields = 'id,name'): Promise<DriveItem[]> {
  const out: DriveItem[] = [];
  let pageToken = '';
  do {
    const url = `${API}/files?${ALL}&pageSize=1000&orderBy=name&q=${encodeURIComponent(query)}`
      + `&fields=${encodeURIComponent(`nextPageToken,files(${fields})`)}`
      + (pageToken ? `&pageToken=${pageToken}` : '');
    const r = await json<{ files: DriveItem[]; nextPageToken?: string }>(await gfetch(url));
    out.push(...r.files);
    pageToken = r.nextPageToken ?? '';
  } while (pageToken);
  return out;
}

export function listFolders(parentId: string): Promise<DriveItem[]> {
  return listAll(`'${q(parentId)}' in parents and mimeType='${FOLDER}' and trashed=false`);
}

export function listFiles(parentId: string): Promise<DriveItem[]> {
  return listAll(`'${q(parentId)}' in parents and mimeType!='${FOLDER}' and trashed=false`);
}

/** Files in a folder whose name contains `text`, newest first. */
export async function findFiles(parentId: string, text: string): Promise<DriveItem[]> {
  const query = `'${q(parentId)}' in parents and mimeType!='${FOLDER}' and trashed=false and name contains '${q(text)}'`;
  const url = `${API}/files?${ALL}&pageSize=20&orderBy=modifiedTime desc&q=${encodeURIComponent(query)}&fields=${encodeURIComponent('files(id,name)')}`;
  return (await json<{ files: DriveItem[] }>(await gfetch(url))).files;
}

/** The contents of a plain-text file on Drive. */
export async function downloadText(id: string): Promise<string> {
  const res = await gfetch(`${API}/files/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true`);
  if (!res.ok) throw new Error(`Google Drive: couldn't read the file (${res.status}).`);
  return res.text();
}

export async function listSharedDrives(): Promise<DriveItem[]> {
  const r = await json<{ drives?: DriveItem[] }>(await gfetch(`${API}/drives?pageSize=100`));
  return r.drives ?? [];
}

export async function folderExists(id: string): Promise<boolean> {
  const r = await gfetch(`${API}/files/${encodeURIComponent(id)}?supportsAllDrives=true&fields=id,trashed`);
  if (r.status === 404) return false;
  const f = await json<{ trashed?: boolean }>(r);
  return !f.trashed;
}

export async function createFolder(name: string, parentId: string): Promise<DriveItem> {
  return json(await gfetch(`${API}/files?supportsAllDrives=true&fields=id,name`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, mimeType: FOLDER, parents: [parentId] }),
  }));
}

export async function findOrCreateFolder(name: string, parentId: string): Promise<DriveItem> {
  const existing = (await listFolders(parentId)).find((f) => f.name.trim().toLowerCase() === name.trim().toLowerCase());
  return existing ?? createFolder(name, parentId);
}

// ---- naming

export interface NameParts {
  num: number;
  digits: number;
  series?: string;
  title: string;
  take?: number;
  date?: Date;
}

/**
 * Fills a pattern such as "{num} - ({series}) {title}". Pieces around an
 * empty token are tidied away, so with no series that gives "001 - Title".
 */
export function renderName(pattern: string, p: NameParts): string {
  const d = p.date ?? new Date();
  const pad = (n: number, w = 2) => String(n).padStart(w, '0');
  const values: Record<string, string> = {
    num: pad(p.num, p.digits),
    series: (p.series ?? '').trim(),
    title: p.title.trim() || 'Untitled',
    take: p.take === undefined ? '' : pad(p.take),
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
  };
  let s = pattern.replace(/\{(num|series|title|take|date)\}/g, (_, k: string) => values[k]);
  s = s.replace(/\(\s*\)|\[\s*\]/g, ''); // empty brackets left by an empty token
  s = s.replace(/\s*-\s*(-\s*)+/g, ' - '); // doubled separators
  s = s.replace(/\s{2,}/g, ' ').replace(/^[\s\-–:]+|[\s\-–:]+$/g, '');
  return s.replace(/[/\\]/g, '-');
}

/** The leading project number of a folder name: "012 - Lawton" -> 12. */
export function leadingNumber(name: string): number | null {
  const m = /^\s*(\d+)/.exec(name);
  return m ? parseInt(m[1], 10) : null;
}

/** A folder name without its leading number, for matching: "012 - Lawton intro" -> "lawton intro". */
export function withoutNumber(name: string): string {
  return name.replace(/^\s*\d+\s*[-–:.]?\s*/, '').trim().toLowerCase();
}

/** Take number already used by files named with the clip pattern (the highest one). */
export function highestTake(files: string[], pattern: string, parts: Omit<NameParts, 'take'>): number {
  const marker = '\u0000TAKE\u0000';
  const rendered = renderName(pattern.replace('{take}', marker), parts);
  const [before, after = ''] = rendered.split(marker);
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp('^' + esc(before.toLowerCase()) + '(\\d+)' + esc(after.toLowerCase()));
  let max = 0;
  for (const f of files) {
    const m = re.exec(f.toLowerCase());
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return max;
}

// ---- resumable upload (the session URL itself authorizes the chunks, so an
// upload can continue after the sign-in token expires)

const CHUNK = 8 * 1024 * 1024; // must be a multiple of 256 KiB

export async function startUpload(name: string, parentId: string, blob: Blob): Promise<string> {
  const res = await gfetch(`${UPLOAD}?uploadType=resumable&supportsAllDrives=true&fields=id,name,webViewLink`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Type': blob.type || 'video/mp4',
      'X-Upload-Content-Length': String(blob.size),
    },
    body: JSON.stringify({ name, parents: [parentId] }),
  });
  if (!res.ok) await json(res);
  const url = res.headers.get('Location');
  if (!url) throw new Error('Google Drive did not return an upload address.');
  return url;
}

export interface UploadedFile { id: string; name: string; webViewLink?: string }

/** Bytes Drive already holds for this session; null = the session is gone. */
async function uploadedSoFar(sessionUrl: string, total: number): Promise<number | 'done' | null> {
  const r = await fetch(sessionUrl, { method: 'PUT', headers: { 'Content-Range': `bytes */${total}` } });
  if (r.status === 200 || r.status === 201) return 'done';
  if (r.status === 308) {
    const range = r.headers.get('Range');
    return range ? parseInt(range.split('-')[1], 10) + 1 : 0;
  }
  if (r.status === 404 || r.status === 410) return null;
  throw new Error(`Google Drive upload check failed (${r.status}).`);
}

export async function sendUpload(
  sessionUrl: string, blob: Blob, onProgress: (sent: number) => void, resume: boolean,
): Promise<UploadedFile | null> {
  const total = blob.size;
  let offset = 0;
  if (resume) {
    const done = await uploadedSoFar(sessionUrl, total);
    if (done === null) return null; // caller starts a new session
    if (done !== 'done') offset = done;
  }
  for (;;) {
    const end = Math.min(offset + CHUNK, total);
    const r = await fetch(sessionUrl, {
      method: 'PUT',
      headers: { 'Content-Range': `bytes ${offset}-${end - 1}/${total}` },
      body: blob.slice(offset, end),
    });
    if (r.status === 200 || r.status === 201) {
      onProgress(total);
      return r.json();
    }
    if (r.status === 308) {
      const range = r.headers.get('Range');
      offset = range ? parseInt(range.split('-')[1], 10) + 1 : end;
      onProgress(offset);
      continue;
    }
    if (r.status === 404 || r.status === 410) return null;
    throw new Error(`Google Drive upload failed (${r.status}).`);
  }
}
