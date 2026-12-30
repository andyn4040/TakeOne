import { useEffect, useState } from 'react';
import type { Route } from '../App';
import { UploadLine, useUploads } from '../components/Uploads';
import { googleConfigured, wasConnected } from '../lib/google';
import { formatDuration, shareOrDownload, type Take } from '../lib/media';
import type { Settings } from '../lib/storage';
import { enqueueTake } from '../lib/uploads';
import { forgetMirrored, mirroredFile } from '../lib/mirror';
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

  // Front-camera takes are recorded as the camera sees them and flipped here.
  const [mirror, setMirror] = useState(take.frontCamera && settings.mirrorRecording);
  const [mirrored, setMirrored] = useState<{ blob: Blob; url: string } | null>(null);
  const [progress, setProgress] = useState(0);
  const [mirrorError, setMirrorError] = useState('');
  const mirroring = mirror && !mirrored && !mirrorError;
  const file = mirror && mirrored ? mirrored.blob : take.blob;

  useEffect(() => () => { URL.revokeObjectURL(take.url); forgetMirrored(take); }, [take]);
  useEffect(() => () => { if (mirrored) URL.revokeObjectURL(mirrored.url); }, [mirrored]);

  useEffect(() => {
    if (!mirror || mirrored || mirrorError) return;
    let live = true;
    mirroredFile(take, (f) => { if (live) setProgress(f); })
      .then((blob) => { if (live) setMirrored({ blob, url: URL.createObjectURL(blob) }); })
      .catch((err) => { if (live) setMirrorError((err as Error).message || 'Mirroring failed.'); });
    return () => { live = false; };
  }, [mirror, mirrored, mirrorError, take]);

  /** The file to save or upload: the mirrored copy when wanted (the original if mirroring failed). */
  const finalFile = (): Promise<Blob> =>
    mirror && !mirrorError ? mirroredFile(take).catch(() => take.blob) : Promise.resolve(take.blob);

  const upload = async () => {
    if (queuedTakes.has(take.url)) return;
    queuedTakes.set(take.url, 'pending');
    const j = await enqueueTake(take, scriptId, await finalFile());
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
      const r = await shareOrDownload(take, file);
      if (r !== 'cancelled') setSaved(r);
    } finally {
      setBusy(false);
    }
  };

  const leave = (r: Route) => {
    // A queued take (or one waiting to be mirrored for upload) is safe until it's uploaded.
    if (!saved && !queuedTakes.has(take.url) && !confirm('This take hasn\'t been saved. Discard it?')) return;
    go(r);
  };

  const locked = Boolean(jobId) || queuedTakes.has(take.url);
  const pct = `${Math.round(progress * 100)}%`;

  return (
    <main className="page review">
      <header className="topbar">
        <button className="round" aria-label="Back to scripts" onClick={() => leave({ name: 'home' })}><Icon name="back" /></button>
        <span className="topbar-title">Your take</span>
        <span className="round placeholder" />
      </header>

      {note && <p className="notice">{note}</p>}

      <section className="hero-card video-card">
        {mirroring ? (
          <>
            {/* Shown flipped while the real mirrored file is made; it replaces this when ready. */}
            <video className="review-video mirrored" src={take.url} playsInline muted preload="metadata" />
            <div className="mirror-progress" role="status">
              <span>Mirroring</span>
              <div className="bar"><i style={{ width: pct }} /></div>
              <span className="muted small">{pct}</span>
            </div>
          </>
        ) : (
          <video key={mirror && mirrored ? mirrored.url : take.url} className="review-video"
            src={mirror && mirrored ? mirrored.url : take.url} controls playsInline />
        )}
      </section>
      <div className="facts">
        <span><b>{formatDuration(take.durationMs)}</b> long</span>
        {!mirroring && <span><b>{(file.size / 1e6).toFixed(1)} MB</b></span>}
        {take.frontCamera && (
          <label className="mirror-toggle">
            <input type="checkbox" checked={mirror} disabled={locked}
              onChange={(e) => { setMirror(e.target.checked); setMirrorError(''); }} />
            Mirrored
          </label>
        )}
      </div>
      {mirrorError && <p className="notice">Couldn’t mirror this take, so it saves as recorded. {mirrorError}</p>}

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
        {/* Waits for the mirrored file: iOS only opens the share sheet straight from a tap. */}
        <button className={(job || driveReady) ? 'pill light' : 'pill'} onClick={save} disabled={busy || mirroring}>
          {mirroring ? `Mirroring… ${pct}` : saved ? 'Save again' : 'Save to Photos'}
        </button>
        <button className={(job || driveReady) ? 'pill-circle light' : 'pill-circle'} aria-label="Save to Photos" onClick={save} disabled={busy || mirroring}>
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
