import { useEffect, useState } from 'react';
import type { Route } from '../App';
import { deleteScript, listScripts, type Script } from '../lib/storage';
import { useOnline } from '../lib/useOnline';
import Uploads from '../components/Uploads';

export default function Home({ go }: { go: (r: Route) => void }) {
  const [scripts, setScripts] = useState<Script[] | null>(null);
  const [error, setError] = useState('');
  const online = useOnline();

  const load = () => listScripts().then(setScripts).catch((e) => setError(String(e)));
  useEffect(() => { load(); }, []);

  const remove = async (s: Script) => {
    if (!confirm(`Delete “${s.title || 'Untitled'}”? This can't be undone.`)) return;
    await deleteScript(s.id);
    load();
  };

  return (
    <main className="page">
      <header className="top">
        <div>
          <h1 className="brand">Take<span>One</span></h1>
          <p className="tagline">Your camera. Your script. Your cadence.</p>
        </div>
        <button className="icon-btn" aria-label="Settings" onClick={() => go({ name: 'settings' })}>
          <svg viewBox="0 0 24 24" width="22" height="22"><path fill="currentColor" d="M19.4 13a7.7 7.7 0 0 0 0-2l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-1.7-1L15 3.5h-4l-.4 2.5a7.6 7.6 0 0 0-1.7 1l-2.4-1-2 3.4 2 1.6a7.7 7.7 0 0 0 0 2l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 0 0 1.7 1l.4 2.5h4l.4-2.5a7.6 7.6 0 0 0 1.7-1l2.4 1 2-3.4zM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z" transform="translate(-1 0)"/></svg>
        </button>
      </header>

      {!online && <p className="notice">Offline. Scripts and recording work; following your voice needs a connection.</p>}
      {error && <p className="notice err">{error}</p>}

      <Uploads onGo={() => go({ name: 'settings' })} />

      <button className="primary wide" onClick={() => go({ name: 'edit' })}>New script</button>

      {scripts && scripts.length === 0 && (
        <div className="empty">
          <p>No scripts yet.</p>
          <p className="muted">Write or paste one, then record while the text follows your voice.</p>
          <button className="link" onClick={() => go({ name: 'check' })}>First time on this phone? Run the device check.</button>
        </div>
      )}

      <ul className="script-list">
        {scripts?.map((s) => (
          <li key={s.id}>
            <button className="script-main" onClick={() => go({ name: 'record', id: s.id })}>
              <strong>
                {s.drive && <span className="catno">No. {String(s.drive.number).padStart(3, '0')}</span>}
                {s.series && <span className="series">{s.series}</span>}
                {s.title || 'Untitled'}
              </strong>
              <span className="muted clamp">{s.body.trim().slice(0, 140) || 'Empty script'}</span>
              <span className="meta">{wordCount(s.body)} words, about {readMinutes(s.body)} to read. Edited {new Date(s.updatedAt).toLocaleDateString()}.</span>
            </button>
            <div className="script-actions">
              <button onClick={() => go({ name: 'record', id: s.id })} className="rec-chip" aria-label="Record">
                <span className="dot" /> Record
              </button>
              <button onClick={() => go({ name: 'edit', id: s.id })}>Edit</button>
              <button onClick={() => remove(s)} className="danger">Delete</button>
            </div>
          </li>
        ))}
      </ul>
    </main>
  );
}

function wordCount(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

function readMinutes(text: string): string {
  const secs = Math.round((wordCount(text) / 150) * 60);
  return secs < 60 ? `${secs}s` : `${Math.floor(secs / 60)}m ${String(secs % 60).padStart(2, '0')}s`;
}
