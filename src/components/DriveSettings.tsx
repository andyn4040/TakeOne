import { useCallback, useState } from 'react';
import { renderName } from '../lib/drive';
import { connectedEmail, googleConfigured, signIn, signOut, validToken, wasConnected } from '../lib/google';
import { DEFAULT_DRIVE, type DriveSettings as Drive, type Settings } from '../lib/storage';
import { resumeWaiting } from '../lib/uploads';
import FolderPicker from './FolderPicker';

interface Props {
  settings: Settings;
  onChange: (s: Settings) => void;
}

export const RETURN_KEY = 'takeone.afterSignIn';

/** Starts Google sign-in, remembering which screen to come back to. */
export function connectGoogle(returnTo: string, selectAccount = false): void {
  localStorage.setItem(RETURN_KEY, returnTo);
  signIn({ selectAccount });
}

export default function DriveSettings({ settings, onChange }: Props) {
  const d = settings.drive;
  const set = (patch: Partial<Drive>) => onChange({ ...settings, drive: { ...d, ...patch } });
  const [picking, setPicking] = useState(false);
  const [, force] = useState(0);
  const needsSignIn = useCallback(() => { setPicking(false); connectGoogle('settings'); }, []);

  if (!googleConfigured()) {
    return (
      <section className="drive">
        <p className="muted small">Google Drive isn’t set up in this build yet (no Google client ID).</p>
      </section>
    );
  }

  const email = connectedEmail();
  const connected = wasConnected();
  const live = Boolean(validToken());
  const sample = { digits: d.digits, series: 'Seller Tips', title: 'Lawton intro' };

  return (
    <section className="drive">
      <div className="row">
        <span>Account</span>
        <span className="grow">{connected ? (email ?? 'Connected') : <span className="muted">Not connected</span>}</span>
        {connected
          ? <button className="small-btn" onClick={() => { signOut(); force((n) => n + 1); }}>Disconnect</button>
          : <button className="small-btn primary" onClick={() => connectGoogle('settings', true)}>Connect</button>}
      </div>
      {connected && (
        <div className="row">
          <span />
          <button className="link" onClick={() => connectGoogle('settings', true)}>Use a different account</button>
        </div>
      )}

      <div className="row">
        <span>Folder</span>
        <span className="grow">{d.rootName || <span className="muted">Not chosen</span>}</span>
        <button className="small-btn" disabled={!connected}
          onClick={() => (live ? setPicking(true) : connectGoogle('settings'))}>
          {d.rootId ? 'Change' : 'Choose'}
        </button>
      </div>

      <label className="row">
        <span>Next number</span>
        <input className="grow num-input" type="number" inputMode="numeric" min={1} placeholder="Auto"
          value={d.nextNumber || ''} onChange={(e) => set({ nextNumber: Math.max(0, Math.floor(+e.target.value || 0)) })} />
      </label>
      <p className="muted small">The next new project gets this number, or the number after the highest folder in {d.rootName ? `“${d.rootName}”` : 'the folder'}, whichever is higher. Leave it on Auto if all your project folders are there.</p>

      <label className="row">
        <span>Upload takes automatically</span>
        <input type="checkbox" checked={d.autoUpload} onChange={(e) => set({ autoUpload: e.target.checked })} />
      </label>

      <details className="naming">
        <summary>Naming &amp; folders</summary>
        <label className="field">
          <span>Project folder</span>
          <input value={d.projectPattern} onChange={(e) => set({ projectPattern: e.target.value })} />
        </label>
        <label className="field">
          <span>Takes folder</span>
          <input value={d.rawFolder} onChange={(e) => set({ rawFolder: e.target.value || DEFAULT_DRIVE.rawFolder })} />
        </label>
        <label className="field">
          <span>Also create</span>
          <input value={d.exportsFolder} placeholder="(nothing)" onChange={(e) => set({ exportsFolder: e.target.value })} />
        </label>
        <label className="field">
          <span>Take file name</span>
          <input value={d.clipPattern} onChange={(e) => set({ clipPattern: e.target.value })} />
        </label>
        <label className="field">
          <span>Number digits</span>
          <input type="number" min={1} max={6} value={d.digits} onChange={(e) => set({ digits: Math.min(6, Math.max(1, +e.target.value || 3)) })} />
        </label>
        <p className="muted small">Tokens: {'{num} {series} {title} {take} {date}'}. Empty ones (like a missing series) drop out with their brackets.</p>
        <button className="link" onClick={() => set({ ...DEFAULT_DRIVE, rootId: d.rootId, rootName: d.rootName, autoUpload: d.autoUpload, series: d.series, nextNumber: d.nextNumber })}>
          Reset naming to defaults
        </button>
      </details>

      <div className="example note-card">
        <div className="muted small">Example</div>
        <code>{d.rootName || 'Folder'}/</code>
        <code>  {renderName(d.projectPattern, { ...sample, num: 12 })}/</code>
        <code>    {d.rawFolder}/{renderName(d.clipPattern, { ...sample, num: 12, take: 3 })}.mp4</code>
        {d.exportsFolder.trim() && <code>    {d.exportsFolder}/</code>}
        <code>  {renderName(d.projectPattern, { num: 13, digits: d.digits, title: 'No series' })}/</code>
      </div>
      <p className="muted small">A folder you already made with the same series and title is reused, number and all.</p>

      {picking && (
        <FolderPicker onClose={() => setPicking(false)} onNeedsSignIn={needsSignIn}
          onPick={(f) => { set({ rootId: f.id, rootName: f.name }); setPicking(false); resumeWaiting(); }} />
      )}
    </section>
  );
}
