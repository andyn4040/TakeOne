import { useEffect, useRef, useState } from 'react';
import type { Route } from '../App';
import { deleteScript, getScript, newScript, saveScript, type Script } from '../lib/storage';

export default function Editor({ id, go }: { id?: string; go: (r: Route) => void }) {
  const [script, setScript] = useState<Script | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(false);
  const exists = useRef(Boolean(id));

  useEffect(() => {
    if (!id) { setScript(newScript()); return; }
    getScript(id).then((s) => setScript(s ?? newScript()));
  }, [id]);

  // Autosave a moment after typing stops, so nothing is lost if iOS kills the app.
  useEffect(() => {
    if (!script || !dirty) return;
    const t = window.setTimeout(() => { persist(); }, 1200);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [script, dirty]);

  if (!script) return <main className="page" />;

  const update = (patch: Partial<Script>) => {
    setScript({ ...script, ...patch });
    setDirty(true);
    setSaved(false);
  };

  async function persist(): Promise<Script> {
    const s = await saveScript({ ...script!, title: script!.title.trim() || firstLine(script!.body) });
    exists.current = true;
    setDirty(false);
    setSaved(true);
    return s;
  }

  const record = async () => {
    const s = await persist();
    go({ name: 'record', id: s.id });
  };

  const back = async () => {
    if (dirty && (script.body.trim() || script.title.trim())) await persist();
    go({ name: 'home' });
  };

  const remove = async () => {
    if (!confirm('Delete this script? This can\'t be undone.')) return;
    if (exists.current) await deleteScript(script.id);
    go({ name: 'home' });
  };

  const paste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) update({ body: script.body ? script.body + '\n\n' + text : text });
    } catch {
      alert('Paste is blocked here. Long-press in the text box and choose Paste.');
    }
  };

  return (
    <main className="page editor">
      <header className="top">
        <button className="text-btn" onClick={back}>‹ Scripts</button>
        <span className="muted small">{dirty ? 'Editing…' : saved ? 'Saved' : ''}</span>
        <button className="text-btn" onClick={() => persist()} disabled={!dirty}>Save</button>
      </header>

      <input className="title-input" placeholder="Script title" value={script.title}
        onChange={(e) => update({ title: e.target.value })} />
      <div className="meta-row">
        <input className="series-input" placeholder="Series (optional)" value={script.series ?? ''}
          onChange={(e) => update({ series: e.target.value })} />
        {script.drive && <span className="catno" title={script.drive.name}>No. {String(script.drive.number).padStart(3, '0')}</span>}
      </div>
      <textarea className="body-input" placeholder={'Write or paste your script.\n\nBlank lines start a new paragraph.'}
        value={script.body} onChange={(e) => update({ body: e.target.value })} />

      <div className="editor-bar">
        <button onClick={paste}>Paste</button>
        {exists.current && <button className="danger" onClick={remove}>Delete</button>}
        <button className="primary" onClick={record} disabled={!script.body.trim()}>
          <span className="dot" /> Record
        </button>
      </div>
    </main>
  );
}

function firstLine(body: string): string {
  const line = body.trim().split('\n')[0] ?? '';
  return line.length > 40 ? line.slice(0, 40).trimEnd() + '…' : line || 'Untitled';
}
