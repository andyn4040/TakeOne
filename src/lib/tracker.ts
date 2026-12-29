import { STOPWORDS } from './normalize';
import type { MatchToken } from './scriptModel';

/**
 * Speech-paced script tracking.
 *
 * The tracker never advances on sound or on time. On every recognizer update
 * it takes the last few recognized words and aligns them (a small local
 * alignment that tolerates skipped, extra and misrecognized words) against
 * a window of the script around the current position. It moves only when
 * the alignment's evidence is strong enough for the distance it would move:
 * a step of a word or two needs one solid word, a jump of a sentence needs
 * several, and going backwards (re-reading a line) needs the most.
 *
 * It is stateless about the transcript itself: the same transcript always
 * gives the same answer, so a pause (no new words) keeps the script still,
 * and a recognizer revising or repeating its interim text cannot drift it.
 */

export interface TrackerOptions {
  /** Recognized words aligned each update. */
  tailLength: number;
  /** Script tokens searched ahead of / behind the position in normal mode. */
  aheadWindow: number;
  backWindow: number;
  /** Ahead window once tracking is lost (wider, but stricter). */
  lostAheadWindow: number;
  /** New recognized words without a confirmed position before tracking counts as lost. */
  lostAfterWords: number;
}

export const DEFAULT_TRACKER_OPTIONS: TrackerOptions = {
  tailLength: 8,
  aheadWindow: 45,
  backWindow: 30,
  lostAheadWindow: 160,
  lostAfterWords: 12,
};

export interface TrackResult {
  /** The position changed. */
  moved: boolean;
  /** The words heard matched the script at the current or a new position. */
  confirmed: boolean;
  lost: boolean;
}

const MATCH = 2;
const SUBSTITUTE = -1;
const GAP_SPOKEN = -0.7; // a recognized word with no script counterpart
const GAP_SCRIPT = -0.6; // a script word the speaker skipped (or wasn't recognized)
const TRAILING = 0.8; // per unmatched most-recent recognized word

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const prev = new Array(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length];
}

/** 0 (different) .. 1 (same), tolerant of plurals and small misrecognitions. */
export function wordSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  const short = Math.min(a.length, b.length);
  if (short <= 2) return 0;
  if (short >= 4 && (a.startsWith(b) || b.startsWith(a))) return 0.85;
  const ratio = 1 - levenshtein(a, b) / Math.max(a.length, b.length);
  return ratio >= 0.72 ? ratio : 0;
}

function weight(word: string): number {
  return STOPWORDS.has(word) ? 0.4 : 1;
}

export class SpeechTracker {
  position = 0;
  lost = false;
  private readonly opts: TrackerOptions;
  /** Recognized words before this index are ignored (set on manual moves). */
  private watermark = 0;
  private lastLength = 0;
  private wordsSinceConfirm = 0;

  constructor(private readonly script: MatchToken[], options: Partial<TrackerOptions> = {}) {
    this.opts = { ...DEFAULT_TRACKER_OPTIONS, ...options };
  }

  /**
   * Manual position change (tap, nudge, paragraph jump). Words heard so far
   * are discarded so they cannot pull the position back.
   */
  setPosition(pos: number, heardLength = this.lastLength): void {
    this.position = Math.max(0, Math.min(pos, this.script.length));
    this.watermark = heardLength;
    this.wordsSinceConfirm = 0;
    this.lost = false;
  }

  /** `heard`: every recognized word so far this take (committed + interim), normalized. */
  update(heard: string[]): TrackResult {
    const grew = heard.length - this.lastLength;
    this.lastLength = heard.length;
    if (this.watermark > heard.length) this.watermark = heard.length; // the recognizer revised its interim text shorter
    if (grew > 0) this.wordsSinceConfirm += grew;

    const from = Math.max(this.watermark, heard.length - this.opts.tailLength);
    const tail = heard.slice(from);
    if (tail.length === 0 || this.position >= this.script.length) {
      return { moved: false, confirmed: false, lost: this.lost };
    }

    const best = this.align(tail);
    if (!best) {
      if (this.wordsSinceConfirm >= this.opts.lostAfterWords) this.lost = true;
      return { moved: false, confirmed: false, lost: this.lost };
    }
    const moved = best.end !== this.position;
    this.position = best.end;
    this.wordsSinceConfirm = 0;
    this.lost = false;
    return { moved, confirmed: true, lost: false };
  }

  private align(tail: string[]): { end: number; score: number } | null {
    const cur = this.position;
    const ahead = this.lost ? this.opts.lostAheadWindow : this.opts.aheadWindow;
    const lo = Math.max(0, cur - this.opts.backWindow);
    const hi = Math.min(this.script.length, cur + ahead);
    const m = tail.length;
    const n = hi - lo;
    if (n <= 0) return null;

    // H = alignment score, E = evidence (weighted matched words) along the same path.
    const H: Float64Array[] = [];
    const E: Float64Array[] = [];
    const lastWasMatch: Uint8Array[] = [];
    for (let i = 0; i <= m; i++) {
      H.push(new Float64Array(n + 1));
      E.push(new Float64Array(n + 1));
      lastWasMatch.push(new Uint8Array(n + 1));
    }

    let best: { end: number; score: number } | null = null;
    for (let i = 1; i <= m; i++) {
      const spoken = tail[i - 1];
      for (let j = 1; j <= n; j++) {
        const scriptWord = this.script[lo + j - 1].norm;
        const sim = wordSimilarity(spoken, scriptWord);
        const w = weight(scriptWord);
        let h = 0;
        let e = 0;
        let matched = 0;
        if (sim > 0) {
          const d = H[i - 1][j - 1] + MATCH * sim * w;
          if (d > h) { h = d; e = E[i - 1][j - 1] + sim * w; matched = 1; }
        } else {
          const d = H[i - 1][j - 1] + SUBSTITUTE;
          if (d > h) { h = d; e = E[i - 1][j - 1]; }
        }
        const up = H[i - 1][j] + GAP_SPOKEN;
        if (up > h) { h = up; e = E[i - 1][j]; matched = 0; }
        const left = H[i][j - 1] + GAP_SCRIPT;
        if (left > h) { h = left; e = E[i][j - 1]; matched = 0; }
        H[i][j] = h;
        E[i][j] = e;
        lastWasMatch[i][j] = matched;

        if (!matched) continue;
        const trailing = m - i;
        if (trailing > 3) continue; // the latest words don't fit here
        const end = lo + j;
        const support = this.localSupport(tail, i, end);
        if (!this.accept(end - cur, e, support, trailing)) continue;
        const delta = end - cur;
        const distance = delta >= 0 ? 0.03 * delta : 0.12 * -delta;
        const score = h - TRAILING * trailing - distance;
        if (!best || score > best.score) best = { end, score };
      }
    }
    return best;
  }

  /**
   * How well the last few heard words (up to tail[i-1]) match the script just
   * before `end`. The alignment can carry old matches across gaps; this makes
   * sure the move is backed by what was said most recently.
   */
  private localSupport(tail: string[], i: number, end: number): number {
    const from = Math.max(0, end - 6);
    const used = new Set<number>();
    let support = 0;
    for (let k = Math.max(0, i - 4); k < i; k++) {
      let bestSim = 0;
      let bestAt = -1;
      for (let s = from; s < end; s++) {
        if (used.has(s)) continue;
        const sim = wordSimilarity(tail[k], this.script[s].norm) * weight(this.script[s].norm);
        if (sim > bestSim) { bestSim = sim; bestAt = s; }
      }
      if (bestAt >= 0) { used.add(bestAt); support += bestSim; }
    }
    return support;
  }

  /** Evidence needed to move `delta` tokens. */
  private accept(delta: number, evidence: number, support: number, trailing: number): boolean {
    if (this.lost) return evidence >= 3.5 && support >= 2.4 && trailing <= 1;
    if (delta < 0) return evidence >= 3 && support >= 2.4 && trailing <= 1;
    if (delta === 0) return true;
    if (delta <= 3) return support >= 1.4;
    if (delta <= 12) return evidence >= 2 && support >= 1.8;
    return evidence >= 3 && support >= 2.4 && trailing <= 2;
  }
}
