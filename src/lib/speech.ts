import { normalizeSpoken } from './normalize';

/**
 * Thin wrapper over the browser's Web Speech API (webkitSpeechRecognition
 * on Safari). It keeps recognition running for the whole take: Safari ends a
 * session on silence or after a while, so it restarts on `end` and carries
 * the words already heard forward.
 *
 * Privacy: on iPhone, Safari's recognizer is Apple's dictation service; audio
 * may be sent to Apple for processing. TakeOne itself sends nothing anywhere.
 */

export type RecognizerState = 'idle' | 'listening' | 'error' | 'unavailable' | 'needs-tap';

export interface RecognizerCallbacks {
  /** Every word heard this take (earlier sessions + current interim), normalized. */
  onWords(words: string[], rawTranscript: string): void;
  onState(state: RecognizerState, detail?: string): void;
}

// Minimal typings: the Web Speech API is not in TypeScript's DOM lib everywhere.
interface SpeechResultAlt { transcript: string; confidence: number }
interface SpeechResult { isFinal: boolean; length: number; [i: number]: SpeechResultAlt }
interface SpeechResultEvent { resultIndex: number; results: { length: number; [i: number]: SpeechResult } }
interface SpeechErrorEvent { error: string; message?: string }
interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: SpeechResultEvent) => void) | null;
  onerror: ((e: SpeechErrorEvent) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getCtor(): SpeechRecognitionCtor | null {
  const w = window as unknown as { SpeechRecognition?: SpeechRecognitionCtor; webkitSpeechRecognition?: SpeechRecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function speechRecognitionAvailable(): boolean {
  return getCtor() !== null;
}

const FATAL = new Set(['not-allowed', 'service-not-allowed', 'language-not-supported']);

export class SpeechFollower {
  private rec: SpeechRecognitionLike | null = null;
  private wanted = false;
  private committed: string[] = [];
  private committedText = '';
  private session: string[] = [];
  private sessionText = '';
  private restartTimer = 0;
  private failures = 0;
  private everListened = false;

  constructor(private readonly cb: RecognizerCallbacks, private readonly lang = 'en-US') {}

  /** Number of words heard so far (for SpeechTracker.setPosition). */
  get heardLength(): number {
    return this.committed.length + this.session.length;
  }

  start(): void {
    if (!getCtor()) {
      this.cb.onState('unavailable', 'This browser has no speech recognition.');
      return;
    }
    this.wanted = true;
    this.committed = [];
    this.committedText = '';
    this.session = [];
    this.sessionText = '';
    this.failures = 0;
    this.everListened = false;
    this.open();
  }

  /**
   * Restarts after Safari refused an automatic restart. Call it from a tap:
   * iOS only lets speech recognition start in response to a user gesture.
   * Words already heard are kept.
   */
  resume(): void {
    if (!getCtor() || this.wanted) return;
    this.wanted = true;
    this.failures = 0;
    this.open();
  }

  stop(): void {
    this.wanted = false;
    window.clearTimeout(this.restartTimer);
    const rec = this.rec;
    this.rec = null;
    if (rec) {
      rec.onend = null;
      rec.onresult = null;
      rec.onerror = null;
      try { rec.abort(); } catch { /* already stopped */ }
    }
    this.cb.onState('idle');
  }

  private open(): void {
    const Ctor = getCtor()!;
    const rec = new Ctor();
    rec.lang = this.lang;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.onstart = () => { this.everListened = true; this.cb.onState('listening'); };
    rec.onresult = (e) => {
      this.failures = 0;
      this.everListened = true;
      let text = '';
      for (let i = 0; i < e.results.length; i++) text += ' ' + e.results[i][0].transcript;
      this.sessionText = text.trim();
      this.session = normalizeSpoken(this.sessionText);
      this.emit();
    };
    rec.onerror = (e) => {
      if (FATAL.has(e.error)) {
        this.wanted = false;
        if (this.everListened && e.error !== 'language-not-supported') {
          // It worked earlier, so this is Safari refusing a restart that wasn't started by a tap.
          this.cb.onState('needs-tap', 'Following stopped. Tap the status to resume.');
          return;
        }
        this.cb.onState('error', e.error === 'language-not-supported'
          ? 'Speech recognition doesn’t support this language. Change it in Settings.'
          : 'Safari isn’t allowed to use speech recognition. On iPhone, turn on Settings › General › Keyboard › Enable Dictation, and allow Microphone for Safari (Settings › Apps › Safari). Then try again.'
            + ` (${e.error})`);
        return;
      }
      if (e.error === 'network') this.cb.onState('error', 'Speech recognition needs a connection (network error). Retrying…');
      // 'no-speech', 'aborted', 'audio-capture', 'network': let onend restart it.
      this.failures++;
    };
    rec.onend = () => {
      // Keep what this session heard, then start a fresh one.
      this.committed = this.committed.concat(this.session);
      this.committedText = (this.committedText + ' ' + this.sessionText).trim();
      this.session = [];
      this.sessionText = '';
      if (!this.wanted) return;
      const delay = Math.min(250 * 2 ** Math.min(this.failures, 4), 4000);
      this.restartTimer = window.setTimeout(() => { if (this.wanted) this.open(); }, delay);
    };
    this.rec = rec;
    try {
      rec.start();
    } catch (err) {
      this.cb.onState('error', `Could not start speech recognition: ${(err as Error).message}`);
    }
  }

  private emit(): void {
    this.cb.onWords(this.committed.concat(this.session), (this.committedText + ' ' + this.sessionText).trim());
  }
}
