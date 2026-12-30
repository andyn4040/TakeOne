import { useRef, useState } from 'react';
import { downloadText, findFiles } from '../lib/drive';
import { NeedsSignIn, validToken, wasConnected } from '../lib/google';
import { parseScripts, type ScriptImport } from '../lib/importScripts';
import { importScripts, listScripts, type Settings } from '../lib/storage';
import { connectGoogle } from './DriveSettings';

interface Props {
  settings: Settings;
  onChange: (s: Settings) => void;
  onDone: () => void;
}

const FILE_NAME = 'TakeOne Scripts';

/** Loads a batch of scripts from a file, from the Drive folder or from the phone. */
export default function ImportScripts({ settings, onChange, onDone }: Props) {
  const d = settings.drive;
  const fileInput = useRef<HTMLInputElement>(null);
  const [found, setFound] = useState<{ data: ScriptImport; from: string; existing: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const read = async (text: string, from: string) => {
    const data = parseScripts(text);
    if (!data.scripts.length) {
      setFound(null);
      setMessage(`No scripts found in “${from}”. Each script needs a line starting with “## ” for its title.`);
      return;
    }
    setMessage('');
    setFound({ data, from, existing: (await listScripts()).length });
  };

  const fromDrive = async () => {
    if (!validToken()) { connectGoogle('settings'); return; }
    setBusy(true);
    setMessage('');
    try {
      const files = (await findFiles(d.rootId, FILE_NAME)).filter((f) => /\.(md|txt)$/i.test(f.name));
      if (!files.length) {
        setMessage(`No “${FILE_NAME}.md” in “${d.rootName}”.`);
        return;
      }
      await read(await downloadText(files[0].id), files[0].name);
    } catch (err) {
      if (err instanceof NeedsSignIn) connectGoogle('settings');
      else setMessage((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const fromFile = async (file: File | undefined) => {
    if (!file) return;
    await read(await file.text(), file.name);
    if (fileInput.current) fileInput.current.value = '';
  };

  const apply = async (mode: 'replace' | 'add') => {
    if (!found) return;
    const { data, existing } = found;
    if (mode === 'replace' && existing
      && !confirm(`Delete your ${existing} script${existing === 1 ? '' : 's'} on this phone and import ${data.scripts.length}? Videos and folders already on Drive aren't touched.`)) return;
    setBusy(true);
    try {
      await importScripts(data.scripts, mode);
      const series = mode === 'replace'
        ? data.series
        : [...d.series, ...data.series.filter((n) => !d.series.some((x) => x.toLowerCase() === n.toLowerCase()))];
      onChange({ ...settings, drive: { ...d, series } });
      setFound(null);
      setMessage(`Imported ${data.scripts.length} script${data.scripts.length === 1 ? '' : 's'}.`);
    } catch (err) {
      setMessage(`Import failed: ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const driveReady = wasConnected() && Boolean(d.rootId);

  return (
    <div className="import-scripts">
      <p className="muted small">
        Load a batch of scripts from “{FILE_NAME}.md”{driveReady ? ` in “${d.rootName}”` : ''} or any text file. Titles start with “## ”; lines starting with “&gt;” are notes and stay out.
      </p>
      <div className="pill-row wrap">
        {driveReady && <button className="small-btn primary" onClick={fromDrive} disabled={busy}>From Drive</button>}
        <button className="small-btn" onClick={() => fileInput.current?.click()} disabled={busy}>From a file</button>
        <input ref={fileInput} type="file" accept=".md,.txt,text/plain,text/markdown" hidden
          onChange={(e) => fromFile(e.target.files?.[0])} />
      </div>

      {found && (
        <div className="note-card import-found">
          <p><b>{found.data.scripts.length} scripts</b> in “{found.from}”{found.data.series.length ? `, series: ${found.data.series.join(', ')}` : ''}.</p>
          <ol className="small">
            {found.data.scripts.map((s) => <li key={s.title}>{s.title}{s.series ? <span className="muted">, {s.series}</span> : null}</li>)}
          </ol>
          <div className="pill-row wrap">
            <button className="small-btn primary" onClick={() => apply('replace')} disabled={busy}>
              {found.existing ? `Replace my ${found.existing} script${found.existing === 1 ? '' : 's'}` : 'Import'}
            </button>
            {found.existing > 0 && <button className="small-btn" onClick={() => apply('add')} disabled={busy}>Add to mine</button>}
            <button className="link" onClick={() => setFound(null)}>Cancel</button>
          </div>
        </div>
      )}
      {message && (
        <p className="small">
          {message}{' '}
          {message.startsWith('Imported') && <button className="link" onClick={onDone}>See scripts</button>}
        </p>
      )}
    </div>
  );
}
