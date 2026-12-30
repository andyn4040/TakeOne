// Scripts live in IndexedDB on this device; settings in localStorage.
// Nothing is synced or uploaded.

export interface Script {
  id: string;
  title: string;
  body: string;
  updatedAt: number;
  /** Optional series name, used in the Drive project folder name. */
  series?: string;
  /** The script's Drive project folder, set on its first upload. */
  drive?: { folderId: string; number: number; name: string; rootId: string };
}

const DB_NAME = 'takeone';
const STORE = 'scripts';
export const UPLOADS = 'uploads';

export function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 2);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(UPLOADS)) db.createObjectStore(UPLOADS, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const req = run(t.objectStore(STORE));
    t.oncomplete = () => { db.close(); resolve(req.result); };
    t.onerror = () => { db.close(); reject(t.error); };
  });
}

export async function listScripts(): Promise<Script[]> {
  const all = await tx<Script[]>('readonly', (s) => s.getAll() as IDBRequest<Script[]>);
  return all.sort((a, b) => b.updatedAt - a.updatedAt);
}

export function getScript(id: string): Promise<Script | undefined> {
  return tx<Script | undefined>('readonly', (s) => s.get(id) as IDBRequest<Script | undefined>);
}

export async function saveScript(script: Script): Promise<Script> {
  const saved = { ...script, updatedAt: Date.now() };
  await tx('readwrite', (s) => s.put(saved));
  return saved;
}

/** Moves every script in series `from` to `to` (undefined = no series), without reordering them. */
export async function renameSeries(from: string, to: string | undefined): Promise<void> {
  const all = await tx<Script[]>('readonly', (s) => s.getAll() as IDBRequest<Script[]>);
  for (const script of all.filter((x) => x.series === from)) {
    await tx('readwrite', (s) => s.put({ ...script, series: to }));
  }
}

/**
 * Saves imported scripts. 'replace' deletes every script on the phone first
 * (projects already on Drive are untouched); 'add' updates a script with the
 * same title and adds the rest. The file's first script ends up at the top.
 */
export async function importScripts(
  items: { title: string; series?: string; body: string }[],
  mode: 'replace' | 'add',
): Promise<void> {
  const existing = await listScripts();
  if (mode === 'replace') {
    for (const old of existing) await deleteScript(old.id);
  }
  const now = Date.now();
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const match = mode === 'add'
      ? existing.find((x) => x.title.trim().toLowerCase() === item.title.trim().toLowerCase())
      : undefined;
    const script: Script = {
      ...(match ?? newScript()),
      title: item.title,
      series: item.series,
      body: item.body,
      updatedAt: now - i, // keeps the file's order on the scripts screen
    };
    await tx('readwrite', (s) => s.put(script));
  }
}

export async function deleteScript(id: string): Promise<void> {
  await tx('readwrite', (s) => s.delete(id));
}

export function newScript(): Script {
  return { id: crypto.randomUUID?.() ?? String(Date.now()) + Math.random(), title: '', body: '', updatedAt: Date.now() };
}

/** Asks the browser not to evict our data under storage pressure. */
export function requestPersistence(): void {
  navigator.storage?.persist?.().catch(() => undefined);
}

export interface Settings {
  fontSize: number; // px
  textColor: string;
  overlayOpacity: number; // 0..1 backdrop behind the text
  textWidth: number; // % of screen width
  textShift: number; // horizontal position, % of screen width (negative = left)
  guideOffset: number; // % from top where the reading line sits
  windowHeight: number; // % from top where the text window ends (text fades out there)
  countdown: 0 | 3 | 5;
  mode: 'speech' | 'fixed';
  wpm: number; // fixed-speed mode
  highlight: boolean;
  lang: string;
  facing: 'user' | 'environment';
  mirrorPreview: boolean;
  /** Save front-camera videos mirrored, as seen in the preview. */
  mirrorRecording: boolean;
  drive: DriveSettings;
}

export interface DriveSettings {
  /** Folder that holds the numbered project folders (e.g. "Social Media"). */
  rootId: string;
  rootName: string;
  projectPattern: string;
  rawFolder: string;
  exportsFolder: string;
  digits: number;
  clipPattern: string;
  /** Upload every take as soon as it's recorded. */
  autoUpload: boolean;
  /** Series names offered in the editor's dropdown. */
  series: string[];
  /** Lowest number for the next new project folder (0 = just follow the folder). */
  nextNumber: number;
}

export const DEFAULT_DRIVE: DriveSettings = {
  rootId: '',
  rootName: '',
  projectPattern: '{num} - ({series}) {title}',
  rawFolder: 'Raw Clips',
  exportsFolder: 'Exports',
  digits: 3,
  clipPattern: '{num} - {title} - Take {take}',
  autoUpload: true,
  series: [],
  nextNumber: 0,
};

export const DEFAULT_SETTINGS: Settings = {
  fontSize: 30,
  textColor: '#ffffff',
  overlayOpacity: 0.45,
  textWidth: 92,
  textShift: 0,
  guideOffset: 20,
  windowHeight: 62,
  countdown: 3,
  mode: 'speech',
  wpm: 150,
  highlight: true,
  lang: 'en-US',
  facing: 'user',
  mirrorPreview: true,
  mirrorRecording: true,
  drive: DEFAULT_DRIVE,
};

const SETTINGS_KEY = 'takeone.settings';

export function loadSettings(): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}');
    return { ...DEFAULT_SETTINGS, ...saved, drive: { ...DEFAULT_DRIVE, ...(saved.drive ?? {}) } };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(s: Settings): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
}

// ---- teleprompter presets: named snapshots of the look/scroll settings

/** The settings a preset captures (not camera, countdown, language). */
export const PRESET_KEYS = [
  'fontSize', 'textColor', 'overlayOpacity', 'textWidth', 'textShift', 'guideOffset', 'windowHeight',
  'highlight', 'mode', 'wpm',
] as const satisfies readonly (keyof Settings)[];

export type PresetValues = Pick<Settings, (typeof PRESET_KEYS)[number]>;

export interface Preset {
  id: string;
  name: string;
  values: PresetValues;
}

const PRESETS_KEY = 'takeone.presets';

export function loadPresets(): Preset[] {
  try {
    const list = JSON.parse(localStorage.getItem(PRESETS_KEY) ?? '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function savePresets(list: Preset[]): void {
  localStorage.setItem(PRESETS_KEY, JSON.stringify(list));
}

export function presetValues(s: Settings): PresetValues {
  const out = {} as Record<string, unknown>;
  for (const k of PRESET_KEYS) out[k] = s[k];
  return out as PresetValues;
}

/** Applies a preset; settings it predates (added later) keep their current value. */
export function applyPreset(s: Settings, p: Preset): Settings {
  return { ...s, ...p.values };
}

export function matchingPreset(s: Settings, list: Preset[]): Preset | undefined {
  return list.find((p) => PRESET_KEYS.every((k) => p.values[k] === undefined || p.values[k] === s[k]));
}
