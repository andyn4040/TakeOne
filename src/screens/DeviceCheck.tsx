import { useEffect, useRef, useState } from 'react';
import type { Route } from '../App';
import {
  describeMediaError, formatDuration, keepAwake, openCamera, pickRecorderType, shareOrDownload, stopStream,
  TakeRecorder, type Take,
} from '../lib/media';
import { SpeechFollower, speechRecognitionAvailable } from '../lib/speech';
import Icon from '../components/Icon';
import NavBar from '../components/NavBar';

/**
 * Stage 1 proof of concept: checks, on the actual phone, each platform
 * feature TakeOne depends on, and in particular whether speech recognition
 * and camera+mic recording can run at the same time. Produces a plain-text
 * report to copy.
 */

const SAMPLE = 'If you own a house that needs work, you don’t have to fix it before you sell. We buy houses as-is, for cash, and can close in as little as fourteen days.';

interface EnvRow { label: string; value: string; ok: boolean | null }

function environment(): EnvRow[] {
  const standalone = window.matchMedia('(display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const types = typeof MediaRecorder === 'undefined' ? [] : [
    'video/mp4;codecs=avc1,mp4a', 'video/mp4', 'video/webm',
  ].filter((t) => MediaRecorder.isTypeSupported(t));
  let shareFiles: boolean | null = null;
  try {
    shareFiles = Boolean(navigator.canShare?.({ files: [new File([new Blob()], 'x.mp4', { type: 'video/mp4' })] }));
  } catch { shareFiles = false; }
  return [
    { label: 'Secure context (HTTPS)', value: String(window.isSecureContext), ok: window.isSecureContext },
    { label: 'Opened from Home Screen', value: standalone ? 'yes (installed PWA)' : 'no (Safari tab)', ok: null },
    { label: 'Camera API', value: String(Boolean(navigator.mediaDevices?.getUserMedia)), ok: Boolean(navigator.mediaDevices?.getUserMedia) },
    { label: 'MediaRecorder', value: typeof MediaRecorder === 'undefined' ? 'missing' : 'present', ok: typeof MediaRecorder !== 'undefined' },
    { label: 'Recording format', value: pickRecorderType() || 'none', ok: pickRecorderType().includes('mp4') ? true : pickRecorderType() ? null : false },
    { label: 'Supported types', value: types.join(', ') || 'none', ok: null },
    { label: 'Speech recognition API', value: speechRecognitionAvailable() ? 'present' : 'missing', ok: speechRecognitionAvailable() },
    { label: 'Share files (share sheet)', value: String(shareFiles), ok: shareFiles },
    { label: 'Screen wake lock', value: String('wakeLock' in navigator), ok: 'wakeLock' in navigator },
    { label: 'Online', value: String(navigator.onLine), ok: null },
    { label: 'User agent', value: navigator.userAgent, ok: null },
  ];
}

export default function DeviceCheck({ go }: { go: (r: Route) => void }) {
  const [env] = useState(environment);
  const [duration, setDuration] = useState(20);
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [level, setLevel] = useState(0);
  const [transcript, setTranscript] = useState('');
  const [log, setLog] = useState<string[]>([]);
  const [take, setTake] = useState<Take | null>(null);
  const [summary, setSummary] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const cleanup = useRef<() => void>(() => undefined);
  const t0 = useRef(0);
  const stats = useRef({ peak: 0, sum: 0, n: 0, silentWhileSpeech: 0, words: 0, firstWordMs: 0, speechStarted: 0, audioMutes: 0 });
  const stopRef = useRef<() => void>(() => undefined);

  const note = (msg: string) => {
    const t = t0.current ? `${((performance.now() - t0.current) / 1000).toFixed(1)}s ` : '';
    setLog((l) => [...l, t + msg]);
  };

  useEffect(() => () => cleanup.current(), []);

  const run = async () => {
    setTake(null); setSummary([]); setLog([]); setTranscript(''); setElapsed(0);
    stats.current = { peak: 0, sum: 0, n: 0, silentWhileSpeech: 0, words: 0, firstWordMs: 0, speechStarted: 0, audioMutes: 0 };
    t0.current = performance.now();
    const follower = new SpeechFollower({
      onWords: (words, raw) => {
        if (!stats.current.firstWordMs && words.length) {
          stats.current.firstWordMs = performance.now() - t0.current;
          note('first words recognized');
        }
        stats.current.words = words.length;
        setTranscript(raw);
      },
      onState: (s, d) => {
        note(`speech: ${s}${d ? ' — ' + d : ''}`);
        if (s === 'listening' && !stats.current.speechStarted) stats.current.speechStarted = performance.now();
      },
    });
    // Started first, synchronously inside the tap: iOS refuses speech
    // recognition that isn't started by a user gesture.
    follower.start();
    note('speech recognition requested (inside the tap)');
    let stream: MediaStream;
    try {
      stream = await openCamera('user', true);
      note('camera + mic granted');
    } catch (err) {
      note('camera/mic FAILED: ' + describeMediaError(err));
      follower.stop();
      return;
    }
    const v = videoRef.current!;
    v.srcObject = stream;
    await v.play().catch(() => undefined);
    const vt = stream.getVideoTracks()[0];
    const at = stream.getAudioTracks()[0];
    note(`video ${JSON.stringify(vt?.getSettings?.() ?? {})}`);
    note(`audio track: ${at ? at.label || 'present' : 'MISSING'}`);
    for (const [name, track] of [['video', vt], ['audio', at]] as const) {
      track?.addEventListener('mute', () => { note(`${name} track MUTED`); if (name === 'audio') stats.current.audioMutes++; });
      track?.addEventListener('unmute', () => note(`${name} track unmuted`));
      track?.addEventListener('ended', () => note(`${name} track ENDED`));
    }

    // Mic level from the same stream that is being recorded.
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AC();
    await ctx.resume().catch(() => undefined);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    ctx.createMediaStreamSource(stream).connect(analyser);
    const buf = new Float32Array(analyser.fftSize);

    const rec = new TakeRecorder(stream);
    try {
      await rec.start((m) => note('recorder error: ' + m));
      note(`recording started (${pickRecorderType() || 'default type'})`);
    } catch (err) {
      note('recorder FAILED: ' + (err as Error).message);
    }


    const release = await keepAwake();
    setRunning(true);

    let raf = 0;
    let silentFrom = -1;
    const meter = () => {
      analyser.getFloatTimeDomainData(buf);
      let sum = 0;
      for (const x of buf) sum += x * x;
      const rms = Math.sqrt(sum / buf.length);
      setLevel(rms);
      const st = stats.current;
      st.peak = Math.max(st.peak, rms);
      st.sum += rms; st.n++;
      if (st.speechStarted && rms < 0.0005) st.silentWhileSpeech++;
      const secs = (performance.now() - t0.current) / 1000;
      // Log each stretch of dead-silent mic, to tell pauses from dropouts.
      if (rms < 0.0005) { if (silentFrom < 0) silentFrom = secs; }
      else if (silentFrom >= 0) {
        if (secs - silentFrom >= 0.25) note(`mic dead-silent ${silentFrom.toFixed(1)}s–${secs.toFixed(1)}s`);
        silentFrom = -1;
      }
      setElapsed(secs);
      raf = requestAnimationFrame(meter);
    };
    raf = requestAnimationFrame(meter);

    let stopped = false;
    const stop = async () => {
      if (stopped) return;
      stopped = true;
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
      if (silentFrom >= 0) note(`mic dead-silent ${silentFrom.toFixed(1)}s–end`);
      follower.stop();
      let result: Take | null = null;
      try {
        result = await rec.stop();
        note(`recording stopped: ${(result.blob.size / 1e6).toFixed(2)} MB, ${result.mime}`);
      } catch (err) {
        note('stop FAILED: ' + (err as Error).message);
      }
      stopStream(stream);
      ctx.close().catch(() => undefined);
      release();
      setRunning(false);
      setTake(result);
      const st = stats.current;
      setSummary([
        `Recording: ${result ? `${result.mime}, ${(result.blob.size / 1e6).toFixed(2)} MB, ${formatDuration(result.durationMs)}` : 'FAILED'}`,
        `Mic level while recording: peak ${st.peak.toFixed(3)}, avg ${(st.sum / Math.max(1, st.n)).toFixed(4)}`,
        `Audio track muted events: ${st.audioMutes}`,
        `Frames with dead-silent mic after speech started: ${st.silentWhileSpeech} of ${st.n}`,
        `Words recognized: ${st.words}${st.firstWordMs ? `, first after ${(st.firstWordMs / 1000).toFixed(1)}s` : ''}`,
        'Play the video below: is your voice in it, for the whole take?',
      ]);
    };
    stopRef.current = stop;
    const timer = window.setTimeout(stop, duration * 1000);
    document.addEventListener('visibilitychange', function onVis() {
      if (document.visibilityState === 'hidden') { note('app went to background'); }
      else note('app back in foreground');
      if (stopped) document.removeEventListener('visibilitychange', onVis);
    });
    cleanup.current = () => { stop(); };
  };

  const report = () => [
    'TakeOne device check — ' + new Date().toISOString(),
    '',
    ...env.map((r) => `${r.label}: ${r.value}`),
    '',
    ...summary,
    '',
    'Transcript: ' + (transcript || '(none)'),
    '',
    'Log:',
    ...log,
  ].join('\n');

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(report());
      setCopied(true);
    } catch {
      alert(report());
    }
  };

  return (
    <main className="page check">
      <header className="topbar">
        <button className="round" aria-label="Back" onClick={() => { cleanup.current(); go({ name: 'home' }); }}><Icon name="back" /></button>
        <span className="topbar-title">Device check</span>
        <span className="round placeholder" />
      </header>
      <h1 className="page-title">Device check</h1>

      <p className="muted">Checks what this phone and this way of opening TakeOne support. Run it once in Safari and once from the Home Screen icon: they can differ.</p>

      <div className="card"><table className="env">
        <tbody>
          {env.map((r) => (
            <tr key={r.label}>
              <td>{r.ok === true ? '✓' : r.ok === false ? '✗' : '·'}</td>
              <td>{r.label}</td>
              <td className="v">{r.value}</td>
            </tr>
          ))}
        </tbody>
      </table></div>

      <h2>Record + speech test</h2>
      <p className="muted small">Records from the front camera and runs speech recognition at the same time. Read this aloud, at your own pace, with a pause or two:</p>
      <blockquote>{SAMPLE}</blockquote>

      <div className="row">
        <span>Length</span>
        <div className="seg">
          {[20, 120, 600].map((d) => (
            <button key={d} className={duration === d ? 'on' : ''} disabled={running} onClick={() => setDuration(d)}>
              {d < 60 ? `${d}s` : `${d / 60} min`}
            </button>
          ))}
        </div>
      </div>

      <div className="check-stage">
        <video ref={videoRef} className="check-video mirrored" playsInline muted autoPlay />
        {running && (
          <div className="check-overlay">
            <span className="rec-timer"><span className="dot" />{formatDuration(elapsed * 1000)} / {formatDuration(duration * 1000)}</span>
            <div className="meter"><div style={{ width: `${Math.min(100, level * 600)}%` }} /></div>
          </div>
        )}
      </div>

      {running
        ? <button className="primary wide" onClick={() => stopRef.current()}>Stop test</button>
        : <button className="primary wide" onClick={run}>{take || log.length ? 'Run again' : 'Start test'}</button>}

      {transcript && <p className="transcript">“{transcript}”</p>}

      {summary.length > 0 && <ul className="summary">{summary.map((s) => <li key={s}>{s}</li>)}</ul>}

      {take && (
        <>
          <video className="review-video" src={take.url} controls playsInline />
          <button className="wide" onClick={() => shareOrDownload(take)}>Test “Save to Photos”</button>
        </>
      )}

      {log.length > 0 && (
        <>
          <h2>Log</h2>
          <pre className="log">{log.join('\n')}</pre>
          <button className="wide" onClick={copy}>{copied ? 'Copied' : 'Copy full report'}</button>
        </>
      )}
      <NavBar current="check" go={(r) => { cleanup.current(); go(r); }} />
    </main>
  );
}
