import { useEffect, useState } from 'react';
import type { Route } from '../App';
import { UploadLine, useUploads } from '../components/Uploads';
import { googleConfigured, wasConnected } from '../lib/google';
import { formatDuration, shareOrDownload, type Take } from '../lib/media';
import type { Settings } from '../lib/storage';
import { enqueueTake } from '../lib/uploads';
import Icon from '../components/Icon';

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
    <main className="page review">
      <header className="topbar">
        <button className="round" aria-label="Back to scripts" onClick={() => leave({ name: 'home' })}><Icon name="back" /></button>
        <span className="topbar-title">Your take</span>
        <span className="round placeholder" />
      </header>

      {note && <p className="notice">{note}</p>}

      <section className="hero-card video-card">
        <video className="review-video" src={take.url} controls playsInline />
      </section>
      <div className="facts">
        <span><b>{formatDuration(take.durationMs)}</b> long</span>
        <span><b>{(take.blob.size / 1e6).toFixed(1)} MB</b></span>
      </div>

      {job && <UploadLine job={job} onGo={() => leave({ name: 'settings' })} />}
      {!job && driveReady && (
        <div className="pill-row">
          <button className="pill" onClick={upload}>Upload to {settings.drive.rootName}</button>
          <button className="pill-circle" aria-label="Upload to Drive" onClick={upload}><Icon name="arrowUp" /></button>
        </div>
      )}
      {!job && googleConfigured() && !driveReady && (
        <button className="link" onClick={() => leave({ name: 'settings' })}>Set up Google Drive to file takes automatically</button>
      )}

      <div className="pill-row">
        <button className={(job || driveReady) ? 'pill light' : 'pill'} onClick={save} disabled={busy}>
          {saved ? 'Save again' : 'Save to Photos'}
        </button>
        <button className={(job || driveReady) ? 'pill-circle light' : 'pill-circle'} aria-label="Save to Photos" onClick={save} disabled={busy}>
          <Icon name="arrowUp" />
        </button>
      </div>
      {saved === 'shared' && <p className="muted small center">If you picked “Save Video”, it’s in Photos.</p>}
      {saved === 'downloaded' && <p className="muted small center">Saved to Downloads (Files app). To get it into Photos: open it in Files, tap Share › Save Video.</p>}

      <div className="row-btns">
        <button className="soft" onClick={() => leave({ name: 'record', id: scriptId })}>Record another take</button>
        <button className="soft" onClick={() => leave({ name: 'edit', id: scriptId })}>Edit script</button>
      </div>
    </main>
  );
}
