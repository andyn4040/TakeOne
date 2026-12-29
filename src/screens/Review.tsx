import { useEffect, useState } from 'react';
import type { Route } from '../App';
import { UploadLine, useUploads } from '../components/Uploads';
import { googleConfigured, wasConnected } from '../lib/google';
import { formatDuration, shareOrDownload, type Take } from '../lib/media';
import type { Settings } from '../lib/storage';
import { enqueueTake } from '../lib/uploads';

interface Props {
  take: Take;
  scriptId: string;
  note?: string;
  settings: Settings;
  go: (r: Route) => void;
}

// Survives React StrictMode's double mount, so a take is queued once.
const queuedTakes = new Map<string, string>(); // take url -> job id

export default function Review({ take, scriptId, note, settings, go }: Props) {
  const [saved, setSaved] = useState<'' | 'shared' | 'downloaded'>('');
  const [busy, setBusy] = useState(false);
  const [jobId, setJobId] = useState(queuedTakes.get(take.url) ?? '');
  const job = useUploads().find((j) => j.id === jobId);
  const driveReady = googleConfigured() && wasConnected() && Boolean(settings.drive.rootId);

  useEffect(() => () => URL.revokeObjectURL(take.url), [take.url]);

  const upload = async () => {
    if (queuedTakes.has(take.url)) return;
    queuedTakes.set(take.url, 'pending');
    const j = await enqueueTake(take, scriptId);
    queuedTakes.set(take.url, j.id);
    setJobId(j.id);
  };

  useEffect(() => {
    if (driveReady && settings.drive.autoUpload) upload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = async () => {
    setBusy(true);
    try {
      const r = await shareOrDownload(take);
      if (r !== 'cancelled') setSaved(r);
    } finally {
      setBusy(false);
    }
  };

  const leave = (r: Route) => {
    // A queued take is safe on the phone until it's uploaded.
    if (!saved && !jobId && !confirm('This take hasn\'t been saved. Discard it?')) return;
    go(r);
  };

  return (
    <main className="page paper review">
      <header className="bar">
        <button className="icon-btn ghost" aria-label="Back to scripts" onClick={() => leave({ name: 'home' })}>‹</button>
        <span className="label">Your take</span>
        <span className="icon-btn" />
      </header>

      <dl className="specs centered">
        <dt>Length</dt><dd>{formatDuration(take.durationMs)}</dd>
        <dt>Size</dt><dd>{(take.blob.size / 1e6).toFixed(1)} MB</dd>
      </dl>

      {note && <p className="notice">{note}</p>}

      <video className="review-video" src={take.url} controls playsInline />

      {job && <UploadLine job={job} onGo={() => leave({ name: 'settings' })} />}
      {!job && driveReady && (
        <button className="torn dark" onClick={upload}>Upload to {settings.drive.rootName}</button>
      )}
      {!job && googleConfigured() && !driveReady && (
        <button className="link" onClick={() => leave({ name: 'settings' })}>Set up Google Drive to file takes automatically</button>
      )}

      <button className={(job || driveReady) ? 'torn' : 'torn dark'} onClick={save} disabled={busy}>
        {saved ? 'Save again' : 'Save to Photos'}
      </button>
      {saved === 'shared' && <p className="muted small center">If you picked “Save Video”, it’s in Photos.</p>}
      {saved === 'downloaded' && <p className="muted small center">Saved to Downloads (Files app). To get it into Photos: open it in Files, tap Share › Save Video.</p>}

      <div className="row-links">
        <button className="link-label" onClick={() => leave({ name: 'record', id: scriptId })}>Record another take</button>
        <button className="link-label" onClick={() => leave({ name: 'edit', id: scriptId })}>Edit script</button>
      </div>
    </main>
  );
}
