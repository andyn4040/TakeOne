import { useEffect, useRef, useState } from 'react';
import type { Route } from '../App';
import { deleteScript, getScript, newScript, saveScript, type Script, type Settings } from '../lib/storage';
import { renderName } from '../lib/drive';
import { catalogNo, readTime, wordCount } from '../lib/text';
import Icon from '../components/Icon';

interface Props {
  id?: string;
  settings: Settings;
  setSettings: (s: Settings) => void;
  go: (r: Route) => void;
}

const NEW_SERIES = '\u0000new';

export default function Editor({ id, settings, setSettings, go }: Props) {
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

  const d = settings.drive;
  const current = script.series?.trim() ?? '';
  const seriesOptions = current && !d.series.includes(current) ? [...d.series, current] : d.series;

  const pickSeries = (value: string) => {
    if (value !== NEW_SERIES) { update({ series: value || undefined }); return; }
    const name = prompt('New series name')?.trim();
    if (!name) return;
    if (!d.series.includes(name)) setSettings({ ...settings, drive: { ...d, series: [...d.series, name] } });
    update({ series: name });
  };

  // What the Drive folder is (or will be) called. The number is only known
  // once the first take uploads, so a new project shows ### in its place.
  let folderLine = '';
  if (script.drive) {
    folderLine = `Drive folder: ${script.drive.name}`;
  } else if (d.rootId) {
    const zero = renderName(d.projectPattern, { num: 0, digits: d.digits, series: script.series, title: script.title.trim() || 'Title' });
    folderLine = `Drive folder: ${zero.replace('0'.repeat(d.digits), '#'.repeat(d.digits))}`;
  }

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
      <header className="topbar">
        <button className="round" aria-label="Back to scripts" onClick={back}><Icon name="back" /></button>
        <span className="topbar-title">{dirty ? 'Editing' : saved ? 'Saved' : script.drive ? catalogNo(script.drive.number) : 'Script'}</span>
        <button className="round dark" aria-label="Save" onClick={() => persist()} disabled={!dirty}><Icon name="done" /></button>
      </header>

      <input className="title-input" placeholder="Title" value={script.title}
        onChange={(e) => update({ title: e.target.value })} />
      <div className="series-select">
        <select aria-label="Series" value={script.series ?? ''} onChange={(e) => pickSeries(e.target.value)}>
          <option value="">No series</option>
          {seriesOptions.map((name) => <option key={name} value={name}>{name}</option>)}
          <option value={NEW_SERIES}>New series…</option>
        </select>
        <Icon name="next" />
      </div>
      {folderLine && <p className="folder-line">{folderLine}</p>}
      <div className="facts">
        <span><b>{wordCount(script.body)}</b> words</span>
        <span><b>{readTime(script.body)}</b> to read</span>
      </div>

      <div className="card sheet-card">
        <textarea className="body-input" placeholder={'Write or paste your script.\n\nBlank lines start a new paragraph.'}
          value={script.body} onChange={(e) => update({ body: e.target.value })} />
      </div>

      <div className="editor-bar">
        <button className="round light" aria-label="Paste" onClick={paste}><Icon name="paste" /></button>
        {exists.current && <button className="round light danger" aria-label="Delete script" onClick={remove}><Icon name="trash" /></button>}
        <div className="pill-row grow-row">
          <button className="pill" onClick={record} disabled={!script.body.trim()}>Record</button>
          <button className="pill-circle" aria-label="Record" onClick={record} disabled={!script.body.trim()}><Icon name="arrow" /></button>
        </div>
      </div>
    </main>
  );
}

function firstLine(body: string): string {
  const line = body.trim().split('\n')[0] ?? '';
  return line.length > 40 ? line.slice(0, 40).trimEnd() + '…' : line || 'Untitled';
}
