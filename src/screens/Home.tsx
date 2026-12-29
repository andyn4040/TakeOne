import { useEffect, useState } from 'react';
import type { Route } from '../App';
import { deleteScript, listScripts, type Script } from '../lib/storage';
import { useOnline } from '../lib/useOnline';
import Uploads from '../components/Uploads';
import Mark from '../components/Mark';
import { catalogNo, readTime, wordCount } from '../lib/text';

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
    <main className="page night home">
      <header className="masthead">
        <Mark />
        <button className="icon-btn ghost" aria-label="Settings" onClick={() => go({ name: 'settings' })}>
          <svg viewBox="0 0 24 24" width="20" height="20"><path fill="none" stroke="currentColor" strokeWidth="1.3" d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2" fill="none" stroke="currentColor" strokeWidth="1.3"/><circle cx="10" cy="17" r="2" fill="none" stroke="currentColor" strokeWidth="1.3"/></svg>
        </button>
      </header>
      <div className="hero">
        <span className="label">Your scripts</span>
        <h1 className="display">Ready when you are</h1>
      </div>

      {!online && <p className="notice">Offline. Scripts and recording work; following your voice needs a connection.</p>}
      {error && <p className="notice err">{error}</p>}

      <Uploads onGo={() => go({ name: 'settings' })} />

      {scripts && scripts.length === 0 && (
        <div className="empty">
          <p className="display small-display">Nothing on the slate yet</p>
          <p className="muted">Write or paste a script, then record while the words follow your voice.</p>
          <button className="link" onClick={() => go({ name: 'check' })}>First time on this phone? Run the device check.</button>
        </div>
      )}

      <ul className="script-list">
        {scripts?.map((s) => (
          <li key={s.id} className="note-card">
            <div className="note-top">
              <span className="label">{s.drive ? catalogNo(s.drive.number) : 'Draft'}</span>
              {s.series && <span className="label">{s.series}</span>}
            </div>
            <button className="script-main" onClick={() => go({ name: 'edit', id: s.id })}>
              <strong className="display">{s.title || 'Untitled'}</strong>
              <span className="clamp">{s.body.trim().slice(0, 160) || 'Empty script'}</span>
            </button>
            <dl className="specs">
              <dt>Words</dt><dd>{wordCount(s.body)}</dd>
              <dt>Read time</dt><dd>{readTime(s.body)}</dd>
            </dl>
            <div className="note-actions">
              <button className="link-label" onClick={() => go({ name: 'edit', id: s.id })}>Edit</button>
              <button className="link-label danger" onClick={() => remove(s)}>Delete</button>
            </div>
            <button className="seal" aria-label={`Record ${s.title || 'script'}`} onClick={() => go({ name: 'record', id: s.id })}>
              <span className="seal-dot" />
            </button>
          </li>
        ))}
      </ul>

      <div className="dock">
        <button className="torn" onClick={() => go({ name: 'edit' })}>New script</button>
      </div>
    </main>
  );
}
