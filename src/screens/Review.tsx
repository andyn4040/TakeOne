import { useEffect, useState } from 'react';
import type { Route } from '../App';
import { formatDuration, shareOrDownload, type Take } from '../lib/media';

interface Props {
  take: Take;
  scriptId: string;
  note?: string;
  go: (r: Route) => void;
}

export default function Review({ take, scriptId, note, go }: Props) {
  const [saved, setSaved] = useState<'' | 'shared' | 'downloaded'>('');
  const [busy, setBusy] = useState(false);

  useEffect(() => () => URL.revokeObjectURL(take.url), [take.url]);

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
    if (!saved && !confirm('This take hasn\'t been saved. Discard it?')) return;
    go(r);
  };

  return (
    <main className="page review">
      <header className="top">
        <button className="text-btn" onClick={() => leave({ name: 'home' })}>‹ Scripts</button>
        <span className="muted small">{formatDuration(take.durationMs)} · {(take.blob.size / 1e6).toFixed(1)} MB · {take.fileName.split('.').pop()?.toUpperCase()}</span>
        <span />
      </header>

      {note && <p className="notice">{note}</p>}

      <video className="review-video" src={take.url} controls playsInline />

      <button className="primary wide" onClick={save} disabled={busy}>
        {saved ? 'Save again' : 'Save to Photos'}
      </button>
      {saved === 'shared' && <p className="muted small center">If you picked “Save Video”, it’s in Photos.</p>}
      {saved === 'downloaded' && <p className="muted small center">Saved to Downloads (Files app). To get it into Photos: open it in Files, tap Share › Save Video.</p>}
      {!saved && <p className="muted small center">Opens the share sheet. Choose <b>Save Video</b>.</p>}

      <div className="row-btns">
        <button onClick={() => leave({ name: 'record', id: scriptId })}>Record another take</button>
        <button onClick={() => leave({ name: 'edit', id: scriptId })}>Edit script</button>
      </div>
    </main>
  );
}
