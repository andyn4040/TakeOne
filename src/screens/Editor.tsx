import { useEffect, useRef, useState } from 'react';
import type { Route } from '../App';
import { deleteScript, getScript, newScript, saveScript, type Script } from '../lib/storage';
import { catalogNo, readTime, wordCount } from '../lib/text';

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
    <main className="page paper editor">
      <header className="bar">
        <button className="icon-btn ghost" aria-label="Back to scripts" onClick={back}>‹</button>
        <span className="label">{dirty ? 'Editing' : saved ? 'Saved' : 'Script'}</span>
        <button className="link-label" onClick={() => persist()} disabled={!dirty}>Save</button>
      </header>

      <input className="title-input display" placeholder="Title" value={script.title}
        onChange={(e) => update({ title: e.target.value })} />

      <dl className="specs centered">
        <dt>Series</dt>
        <dd><input className="series-input" placeholder="optional" value={script.series ?? ''}
          onChange={(e) => update({ series: e.target.value })} /></dd>
        <dt>Words</dt><dd>{wordCount(script.body)}</dd>
        <dt>Read time</dt><dd>{readTime(script.body)}</dd>
        {script.drive && <><dt>Catalog</dt><dd title={script.drive.name}>{catalogNo(script.drive.number)}</dd></>}
      </dl>

      <div className="note-card sheet-card">
        <textarea className="body-input" placeholder={'Write or paste your script.\n\nBlank lines start a new paragraph.'}
          value={script.body} onChange={(e) => update({ body: e.target.value })} />
      </div>

      <div className="editor-bar">
        <button className="link-label" onClick={paste}>Paste</button>
        {exists.current && <button className="link-label danger" onClick={remove}>Delete</button>}
        <button className="torn dark" onClick={record} disabled={!script.body.trim()}>Record</button>
      </div>
    </main>
  );
}

function firstLine(body: string): string {
  const line = body.trim().split('\n')[0] ?? '';
  return line.length > 40 ? line.slice(0, 40).trimEnd() + '…' : line || 'Untitled';
}
