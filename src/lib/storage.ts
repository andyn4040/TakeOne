// Scripts live in IndexedDB on this device; settings in localStorage.
// Nothing is synced or uploaded.

export interface Script {
  id: string;
  title: string;
  body: string;
  updatedAt: number;
}

const DB_NAME = 'takeone';
const STORE = 'scripts';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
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
}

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
};

const SETTINGS_KEY = 'takeone.settings';

export function loadSettings(): Settings {
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(s: Settings): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
}
