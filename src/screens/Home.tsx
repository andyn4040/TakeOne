import { useEffect, useMemo, useState } from 'react';
import type { Route } from '../App';
import { deleteScript, listScripts, type Script } from '../lib/storage';
import { useOnline } from '../lib/useOnline';
import { catalogNo, readTime, wordCount } from '../lib/text';
import Uploads from '../components/Uploads';
import Icon from '../components/Icon';
import Lens from '../components/Lens';
import NavBar from '../components/NavBar';

export default function Home({ go }: { go: (r: Route) => void }) {
  const [scripts, setScripts] = useState<Script[] | null>(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const online = useOnline();

  const load = () => listScripts().then(setScripts).catch((e) => setError(String(e)));
  useEffect(() => { load(); }, []);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!scripts || !q) return scripts;
    return scripts.filter((s) => [s.title, s.series ?? '', s.body].some((t) => t.toLowerCase().includes(q)));
  }, [scripts, query]);

  const remove = async (s: Script) => {
    if (!confirm(`Delete “${s.title || 'Untitled'}”? This can't be undone.`)) return;
    await deleteScript(s.id);
    load();
  };

  const count = scripts?.length ?? 0;

  return (
    <main className="page home">
      <header className="topbar">
        <img className="avatar" src="./icons/icon.svg" alt="" />
        <button className="round" aria-label="Settings" onClick={() => go({ name: 'settings' })}><Icon name="settings" /></button>
      </header>

      <section className="hero-card">
        <div className="hero-text">
          <h1>Your script.<br />Your cadence.</h1>
          <p>{count === 0 ? 'Write one, then record while it follows your voice.' : `${count} ${count === 1 ? 'script' : 'scripts'} ready to record`}</p>
        </div>
        <Lens size={128} />
        <div className="pill-row">
          <button className="pill" onClick={() => go({ name: 'edit' })}>New script</button>
          <button className="pill-circle" aria-label="New script" onClick={() => go({ name: 'edit' })}><Icon name="plus" /></button>
        </div>
      </section>

      {!online && <p className="notice">Offline. Scripts and recording work; following your voice needs a connection.</p>}
      {error && <p className="notice err">{error}</p>}

      {count > 2 && (
        <label className="search">
          <span className="search-ico"><Icon name="search" /></span>
          <input type="search" placeholder="Search scripts" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
      )}

      <Uploads onGo={() => go({ name: 'settings' })} />

      {scripts && scripts.length === 0 && (
        <button className="link center" onClick={() => go({ name: 'check' })}>First time on this phone? Run the device check.</button>
      )}
      {shown && shown.length === 0 && count > 0 && <p className="muted center">No scripts match “{query}”.</p>}

      <ul className="script-list">
        {shown?.map((s) => (
          <li key={s.id} className="card script-card">
            <div className="card-head">
              <button className="card-title" onClick={() => go({ name: 'edit', id: s.id })}>
                {(s.drive || s.series) && (
                  <span className="card-kicker">{[s.drive && catalogNo(s.drive.number), s.series].filter(Boolean).join('  ')}</span>
                )}
                <span className="card-name">{s.title || 'Untitled'}</span>
              </button>
              <button className="round light" aria-label={`Edit ${s.title || 'script'}`} onClick={() => go({ name: 'edit', id: s.id })}>
                <Icon name="edit" size={18} />
              </button>
            </div>
            <p className="clamp">{s.body.trim().slice(0, 160) || 'Empty script'}</p>
            <div className="facts">
              <span><b>{wordCount(s.body)}</b> words</span>
              <span><b>{readTime(s.body)}</b> to read</span>
              <button className="link small danger-link" onClick={() => remove(s)}>Delete</button>
            </div>
            <div className="pill-row">
              <button className="pill" onClick={() => go({ name: 'record', id: s.id })}>Record</button>
              <button className="pill-circle" aria-label={`Record ${s.title || 'script'}`} onClick={() => go({ name: 'record', id: s.id })}>
                <Icon name="arrow" />
              </button>
            </div>
          </li>
        ))}
      </ul>

      <NavBar current="home" go={go} />
    </main>
  );
}
