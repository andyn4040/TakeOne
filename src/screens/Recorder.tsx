import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Route } from '../App';
import Prompter from '../components/Prompter';
import SettingsForm from '../components/SettingsForm';
import {
  describeMediaError, formatDuration, keepAwake, openCamera, stopStream, TakeRecorder, type Facing,
} from '../lib/media';
import { buildScriptModel, tokenAtWord, wordAtToken } from '../lib/scriptModel';
import { SpeechFollower, speechRecognitionAvailable, type RecognizerState } from '../lib/speech';
import { getScript, type Script, type Settings } from '../lib/storage';
import { SpeechTracker } from '../lib/tracker';
import { useOnline } from '../lib/useOnline';
import Icon from '../components/Icon';

type Phase = 'starting' | 'preview' | 'countdown' | 'recording' | 'paused' | 'stopping' | 'error';
type Status = 'Ready' | 'Listening' | 'Following' | 'Searching…' | 'Tracking paused' | 'Fixed speed' | 'Speech unavailable' | 'Speech error' | 'Tap to resume';

interface Props {
  scriptId: string;
  settings: Settings;
  setSettings: (s: Settings) => void;
  go: (r: Route) => void;
}

export default function Recorder({ scriptId, settings, setSettings, go }: Props) {
  const [script, setScript] = useState<Script | null>(null);
  const model = useMemo(() => buildScriptModel(script?.body ?? ''), [script]);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<TakeRecorder | null>(null);
  const followerRef = useRef<SpeechFollower | null>(null);
  const trackerRef = useRef<SpeechTracker | null>(null);

  const [phase, setPhase] = useState<Phase>('starting');
  const phaseRef = useRef<Phase>('starting');
  const setPhaseBoth = (p: Phase) => { phaseRef.current = p; setPhase(p); };
  const [facing, setFacing] = useState<Facing>(settings.facing);
  const [error, setError] = useState('');
  const [countdown, setCountdown] = useState(0);
  const [position, setPosition] = useState(0); // token index
  const [status, setStatus] = useState<Status>('Ready');
  const [speechNote, setSpeechNote] = useState('');
  const [heldTracking, setHeldTracking] = useState(false);
  const heldRef = useRef(false);
  const [panel, setPanel] = useState(false);
  const lastConfirm = useRef(0);
  const fixedWordRef = useRef(0); // fractional word position in fixed-speed mode
  const online = useOnline();

  const currentWord = wordAtToken(model, position);

  // ---- load script, tracker
  useEffect(() => { getScript(scriptId).then((s) => s ? setScript(s) : go({ name: 'home' })); }, [scriptId, go]);
  useEffect(() => { trackerRef.current = new SpeechTracker(model.tokens); setPosition(0); }, [model]);

  // ---- camera
  const startCamera = useCallback(async (f: Facing) => {
    stopStream(streamRef.current);
    streamRef.current = null;
    setPhaseBoth('starting');
    try {
      const stream = await openCamera(f, true);
      streamRef.current = stream;
      const v = videoRef.current;
      if (v) {
        v.srcObject = stream;
        await v.play().catch(() => undefined);
      }
      setError('');
      setPhaseBoth('preview');
    } catch (err) {
      setError(describeMediaError(err));
      setPhaseBoth('error');
    }
  }, []);

  useEffect(() => {
    startCamera(facing);
    return () => stopStream(streamRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let release = () => undefined as void;
    keepAwake().then((r) => { release = r; });
    return () => release();
  }, []);

  // ---- manual position
  const moveTo = useCallback((token: number) => {
    const t = trackerRef.current;
    if (!t) return;
    t.setPosition(token, followerRef.current?.heardLength ?? 0);
    fixedWordRef.current = wordAtToken(model, t.position);
    setPosition(t.position);
  }, [model]);

  const jumpPhrase = (dir: 1 | -1) => {
    const starts = model.phraseStarts;
    const cur = Math.min(currentWord, model.words.length);
    let target: number;
    if (dir > 0) target = starts.find((s) => s > cur) ?? model.words.length;
    else {
      const prev = starts.filter((s) => s < cur);
      target = prev.length ? prev[prev.length - 1] : 0;
    }
    moveTo(tokenAtWord(model, target));
  };

  const jumpParagraph = (dir: 1 | -1) => {
    const starts = model.paragraphStarts;
    const cur = Math.min(currentWord, model.words.length);
    let target: number;
    if (dir > 0) target = starts.find((s) => s > cur) ?? model.words.length;
    else {
      const here = [...starts].reverse().find((s) => s <= cur) ?? 0;
      // Going back from mid-paragraph returns to its start; from its start, to the previous one.
      target = here < cur ? here : ([...starts].reverse().find((s) => s < here) ?? 0);
    }
    moveTo(tokenAtWord(model, target));
  };

  // ---- speech following
  const startFollowing = useCallback(() => {
    if (settings.mode !== 'speech') { setStatus('Fixed speed'); return; }
    if (!speechRecognitionAvailable()) {
      setStatus('Speech unavailable');
      setSpeechNote('This browser has no speech recognition. Use the arrows, tap a word, or switch to fixed speed.');
      return;
    }
    const follower = new SpeechFollower({
      onWords: (words) => {
        const t = trackerRef.current;
        // Listening starts on the Record tap (iOS requires that); words said during the countdown don't count.
        if (!t || heldRef.current || phaseRef.current !== 'recording') return;
        const r = t.update(words);
        if (r.confirmed) lastConfirm.current = performance.now();
        if (r.moved) setPosition(t.position);
        setStatus(r.lost ? 'Searching…' : r.confirmed ? 'Following' : 'Listening');
      },
      onState: (state: RecognizerState, detail?: string) => {
        if (state === 'listening') { setSpeechNote(''); if (!heldRef.current) setStatus('Listening'); }
        if (state === 'error') { setStatus('Speech error'); setSpeechNote(detail ?? ''); }
        if (state === 'needs-tap') { setStatus('Tap to resume'); setSpeechNote(detail ?? ''); }
        if (state === 'unavailable') { setStatus('Speech unavailable'); setSpeechNote(detail ?? ''); }
      },
    }, settings.lang);
    followerRef.current = follower;
    follower.start();
    // Words said before this take started don't count.
    trackerRef.current?.setPosition(trackerRef.current.position, 0);
  }, [settings.mode, settings.lang]);

  const stopFollowing = useCallback(() => {
    followerRef.current?.stop();
    followerRef.current = null;
  }, []);

  // "Following" decays to "Listening" after a quiet spell.
  useEffect(() => {
    if (phase !== 'recording' || settings.mode !== 'speech') return;
    const t = window.setInterval(() => {
      setStatus((s) => (s === 'Following' && performance.now() - lastConfirm.current > 2500 ? 'Listening' : s));
    }, 500);
    return () => window.clearInterval(t);
  }, [phase, settings.mode]);

  const toggleHold = () => {
    const held = !heldRef.current;
    heldRef.current = held;
    setHeldTracking(held);
    if (held) setStatus('Tracking paused');
    else {
      // Drop anything said while held, so it can't move the script on resume.
      moveTo(trackerRef.current?.position ?? 0);
      setStatus(settings.mode === 'speech' ? 'Listening' : 'Fixed speed');
    }
  };

  /** The status pill: holds/resumes tracking, or restarts listening (from this tap) after Safari stopped it. */
  const onStatusTap = () => {
    if (status === 'Tap to resume') { followerRef.current?.resume(); return; }
    if (status === 'Speech error') { stopFollowing(); startFollowing(); return; }
    toggleHold();
  };

  // ---- fixed-speed mode
  useEffect(() => {
    if (settings.mode !== 'fixed' || phase !== 'recording') return;
    fixedWordRef.current = currentWord;
    let last = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      if (!heldRef.current) {
        const before = Math.floor(fixedWordRef.current);
        fixedWordRef.current += (settings.wpm / 60) * dt;
        const after = Math.floor(fixedWordRef.current);
        if (after !== before && trackerRef.current) {
          trackerRef.current.position = tokenAtWord(model, after);
          setPosition(trackerRef.current.position);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.mode, settings.wpm, phase, model]);

  // ---- recording
  const beginRecording = useCallback(async () => {
    const stream = streamRef.current;
    if (!stream) return;
    try {
      const mirror = facing === 'user' && settings.mirrorRecording ? videoRef.current ?? undefined : undefined;
      const rec = new TakeRecorder(stream, mirror);
      await rec.start((msg) => setError(msg));
      recorderRef.current = rec;
      setPhaseBoth('recording');
      // Listening began at the tap; only words from here on move the script.
      const t = trackerRef.current;
      if (t) t.setPosition(t.position, followerRef.current?.heardLength ?? 0);
    } catch (err) {
      stopFollowing();
      setError(describeMediaError(err));
      setPhaseBoth('preview');
    }
  }, [stopFollowing, facing, settings.mirrorRecording]);

  const startCountdown = () => {
    setPanel(false);
    // Must run inside this tap: iOS Safari refuses speech recognition that isn't started by a user gesture.
    startFollowing();
    if (!settings.countdown) { beginRecording(); return; }
    setPhaseBoth('countdown');
    let n = settings.countdown;
    setCountdown(n);
    const t = window.setInterval(() => {
      n -= 1;
      if (phaseRef.current !== 'countdown') { window.clearInterval(t); return; }
      if (n <= 0) { window.clearInterval(t); beginRecording(); } else setCountdown(n);
    }, 1000);
  };

  const finish = useCallback(async (note?: string) => {
    const rec = recorderRef.current;
    if (!rec || phaseRef.current === 'stopping') return;
    setPhaseBoth('stopping');
    stopFollowing();
    try {
      const take = await rec.stop();
      recorderRef.current = null;
      stopStream(streamRef.current);
      streamRef.current = null;
      if (take.blob.size === 0) throw new Error('The recording came back empty.');
      go({ name: 'review', id: scriptId, take, note });
    } catch (err) {
      setError(`Could not finish the recording: ${(err as Error).message}`);
      startCamera(facing);
    }
  }, [go, scriptId, stopFollowing, startCamera, facing]);

  const togglePause = () => {
    const rec = recorderRef.current;
    if (!rec) return;
    if (phase === 'recording') {
      rec.pause();
      stopFollowing();
      setPhaseBoth('paused');
      setStatus('Tracking paused');
    } else if (phase === 'paused') {
      rec.resume();
      setPhaseBoth('recording');
      startFollowing();
    }
  };

  // iOS stops the camera when the app leaves the foreground: save what we have.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden' && (phaseRef.current === 'recording' || phaseRef.current === 'paused')) {
        finish('Recording stopped because TakeOne left the screen. Everything up to that point was kept.');
      }
    };
    document.addEventListener('visibilitychange', onHide);
    const track = streamRef.current?.getVideoTracks()[0];
    const onEnded = () => {
      if (phaseRef.current === 'recording' || phaseRef.current === 'paused') finish('The camera stopped unexpectedly. Everything up to that point was kept.');
    };
    track?.addEventListener('ended', onEnded);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      track?.removeEventListener('ended', onEnded);
    };
  }, [finish, phase]);

  // Clean up if we leave mid-take.
  useEffect(() => () => {
    followerRef.current?.stop();
    if (recorderRef.current?.state === 'recording' || recorderRef.current?.state === 'paused') recorderRef.current.stop().catch(() => undefined);
  }, []);

  const flip = () => {
    const next: Facing = facing === 'user' ? 'environment' : 'user';
    setFacing(next);
    setSettings({ ...settings, facing: next });
    startCamera(next);
  };

  const leave = () => {
    if ((phase === 'recording' || phase === 'paused') && !confirm('Stop and discard this take?')) return;
    stopFollowing();
    stopStream(streamRef.current);
    go({ name: 'home' });
  };

  const live = phase === 'recording' || phase === 'paused';
  const mirrored = facing === 'user' && settings.mirrorPreview;

  return (
    <main className="recorder">
      <video ref={videoRef} className={'preview' + (mirrored ? ' mirrored' : '')} playsInline muted autoPlay />

      {script && (
        <Prompter model={model} currentWord={currentWord} settings={settings}
          onTapWord={(w) => moveTo(tokenAtWord(model, w))} />
      )}

      <div className={"hud-top" + (live ? " receded" : "")}>
        <button className="hud-btn" onClick={leave} aria-label="Close"><Icon name="close" /></button>
        <div className="hud-right">
          {!live && <button className="hud-btn" onClick={flip} aria-label="Switch camera" disabled={phase !== 'preview'}><Icon name="flip" /></button>}
          <button className="hud-btn" onClick={() => setPanel((p) => !p)} aria-label="Teleprompter settings"><Icon name="type" /></button>
        </div>
      </div>

      {phase === 'countdown' && <div className="countdown">{countdown}</div>}

      {phase === 'error' && (
        <div className="sheet error-sheet">
          <p>{error}</p>
          <div className="row-btns">
            <button onClick={() => startCamera(facing)}>Try again</button>
            <button onClick={() => go({ name: 'home' })}>Back</button>
          </div>
        </div>
      )}

      {panel && (
        <div className="sheet settings-sheet">
          <div className="sheet-head">
            <strong>Teleprompter</strong>
            <button className="text-btn" onClick={() => setPanel(false)}>Done</button>
          </div>
          <SettingsForm settings={settings} onChange={setSettings} compact />
          {live && <p className="muted small">The scrolling mode applies from the next take.</p>}
        </div>
      )}

      <div className="hud-bottom">
        <div className="status-row">
          {/* The timer lives down here, away from the script at the top of the screen. */}
          {live && (
            <RecTimer recorder={recorderRef} paused={phase === 'paused'} />
          )}
          <button className={'status ' + statusClass(status)} onClick={live ? onStatusTap : undefined}>
            <span className="status-dot" />
            {live ? status : settings.mode === 'speech' ? 'Follows your voice' : `Fixed · ${settings.wpm} wpm`}
            {live && status !== 'Tap to resume' && <span className="status-hint">{status === 'Speech error' ? 'tap to retry' : heldTracking ? 'tap to resume' : 'tap to hold'}</span>}
          </button>
          {!online && settings.mode === 'speech' && <span className="hud-pill warn">Offline</span>}
        </div>
        {(speechNote || (error && phase !== 'error')) && <p className="hud-note">{speechNote || error}</p>}

        <div className="controls">
          <button className="ctl" onClick={() => jumpParagraph(-1)} aria-label="Previous paragraph"><Icon name="prevPara" /></button>
          <button className="ctl" onClick={() => jumpPhrase(-1)} aria-label="Back one phrase"><Icon name="back" /></button>
          {live ? (
            <button className="shutter stop" onClick={() => finish()} aria-label="Stop recording"><span /></button>
          ) : (
            <button className="shutter" onClick={phase === 'countdown' ? () => { stopFollowing(); setPhaseBoth('preview'); } : startCountdown}
              disabled={phase !== 'preview' && phase !== 'countdown'} aria-label={phase === 'countdown' ? 'Cancel countdown' : 'Record'}>
              <span />
            </button>
          )}
          <button className="ctl" onClick={() => jumpPhrase(1)} aria-label="Forward one phrase"><Icon name="next" /></button>
          <button className="ctl" onClick={() => jumpParagraph(1)} aria-label="Next paragraph"><Icon name="nextPara" /></button>
        </div>
        {live && recorderRef.current?.canPause && (
          <button className="pause-btn" onClick={togglePause}>{phase === 'paused' ? 'Resume recording' : 'Pause recording'}</button>
        )}
      </div>
    </main>
  );
}

function statusClass(s: Status): string {
  switch (s) {
    case 'Following': return 'ok';
    case 'Listening': case 'Fixed speed': case 'Ready': return 'idle';
    case 'Searching…': case 'Tracking paused': case 'Tap to resume': return 'warn';
    default: return 'bad';
  }
}

/**
 * The recording time. It ticks on its own, so the rest of the recording
 * screen (camera, script) isn't redrawn every tick.
 */
function RecTimer({ recorder, paused }: { recorder: React.RefObject<TakeRecorder | null>; paused: boolean }) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const tick = () => setElapsed(recorder.current?.elapsedMs() ?? 0);
    tick();
    const t = window.setInterval(tick, 250);
    return () => window.clearInterval(t);
  }, [recorder]);
  return (
    <div className={'rec-timer' + (paused ? ' paused' : '')} role="timer" aria-label="Recording time">
      <span className="dot" />{formatDuration(elapsed)}
    </div>
  );
}
