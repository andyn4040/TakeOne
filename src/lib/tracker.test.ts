import { describe, expect, it } from 'vitest';
import { normalizeChunk, normalizeSpoken } from './normalize';
import { buildScriptModel, wordAtToken } from './scriptModel';
import { SpeechTracker } from './tracker';

const SCRIPT = `Hi, I'm Andy with Windhaven Home Buyers.

If you own a house in Lawton that needs work, you don't have to fix it before you sell.
We buy houses as-is, for cash, and we can close in as little as 14 days.

There are no agent commissions, no repairs, and no showings.
Call us today for a fair cash offer on your property.`;

const model = buildScriptModel(SCRIPT);
const scriptTokens = model.tokens.map((t) => t.norm);

/** Feeds `text` one word at a time, as interim results grow, on top of `heard`. */
function speak(tracker: SpeechTracker, heard: string[], text: string): string[] {
  const words = normalizeSpoken(text);
  let out = heard;
  for (const w of words) {
    out = [...out, w];
    tracker.update(out);
  }
  return out;
}

function tokenIndexAfter(phrase: string): number {
  // position just after the first occurrence of the phrase in the script tokens
  const p = normalizeSpoken(phrase);
  for (let i = 0; i + p.length <= scriptTokens.length; i++) {
    if (p.every((w, k) => scriptTokens[i + k] === w)) return i + p.length;
  }
  throw new Error('phrase not in script: ' + phrase);
}

describe('normalize', () => {
  it('expands numbers, money and ordinals the same way on both sides', () => {
    expect(normalizeChunk('14')).toEqual(['fourteen']);
    expect(normalizeChunk('$250,000.')).toEqual(['two', 'hundred', 'fifty', 'thousand']);
    expect(normalizeChunk('1st')).toEqual(['first']);
    expect(normalizeChunk('21st')).toEqual(['twenty', 'first']);
    expect(normalizeChunk('5%')).toEqual(['five', 'percent']);
    expect(normalizeChunk("don't")).toEqual(['dont']);
    expect(normalizeChunk('as-is,')).toEqual(['as', 'is']);
    expect(normalizeSpoken('um so uh we buy')).toEqual(['so', 'we', 'buy']);
  });
});

describe('script model', () => {
  it('keeps paragraphs, lines and phrases', () => {
    expect(model.paragraphStarts.length).toBe(3);
    expect(model.lines.filter((l) => l.start === l.end).length).toBe(2);
    expect(model.words[0].text).toBe('Hi,');
    expect(model.phraseStarts.length).toBe(5);
  });
});

describe('SpeechTracker', () => {
  it('follows clean speech word by word', () => {
    const t = new SpeechTracker(model.tokens);
    speak(t, [], "Hi I'm Andy with Windhaven Home Buyers");
    expect(t.position).toBe(tokenIndexAfter('home buyers'));
    speak(t, normalizeSpoken("Hi I'm Andy with Windhaven Home Buyers"), 'If you own a house in Lawton');
    expect(t.position).toBe(tokenIndexAfter('a house in lawton'));
  });

  it('stays still through a pause (same transcript, repeated updates)', () => {
    const t = new SpeechTracker(model.tokens);
    const heard = speak(t, [], "Hi I'm Andy with Windhaven Home Buyers");
    const pos = t.position;
    for (let k = 0; k < 50; k++) t.update(heard);
    expect(t.position).toBe(pos);
  });

  it('does not move on filler or on non-script chatter', () => {
    const t = new SpeechTracker(model.tokens);
    let heard = speak(t, [], "Hi I'm Andy with Windhaven Home Buyers");
    const pos = t.position;
    heard = speak(t, heard, 'um uh hold on let me grab my coffee real quick');
    expect(t.position).toBe(pos);
  });

  it('tolerates misrecognized and skipped words', () => {
    const t = new SpeechTracker(model.tokens);
    let heard = speak(t, [], "Hi I'm Andy with Wind haven Home Buyer");
    expect(t.position).toBeGreaterThanOrEqual(tokenIndexAfter('home') );
    // skips "that needs work", says "lotion" for "Lawton"
    heard = speak(t, heard, 'if you own a house in lotion you dont have to fix it before you sell');
    expect(t.position).toBe(tokenIndexAfter('before you sell'));
  });

  it('handles numbers spoken as words or digits', () => {
    const t = new SpeechTracker(model.tokens);
    t.setPosition(tokenIndexAfter('we buy houses as is for cash'));
    speak(t, [], 'and we can close in as little as fourteen days');
    expect(t.position).toBe(tokenIndexAfter('fourteen days'));
    const t2 = new SpeechTracker(model.tokens);
    t2.setPosition(tokenIndexAfter('we buy houses as is for cash'));
    speak(t2, [], 'and we can close in as little as 14 days');
    expect(t2.position).toBe(tokenIndexAfter('fourteen days'));
  });

  it('does not jump far ahead on a stray matching word', () => {
    const t = new SpeechTracker(model.tokens);
    speak(t, [], "Hi I'm Andy");
    const pos = t.position;
    // "property" is the last word of the script; one word is not enough evidence to jump there
    speak(t, normalizeSpoken("Hi I'm Andy"), 'property');
    expect(t.position).toBe(pos);
  });

  it('catches up when the speaker skips a whole sentence', () => {
    const t = new SpeechTracker(model.tokens);
    let heard = speak(t, [], "Hi I'm Andy with Windhaven Home Buyers");
    heard = speak(t, heard, 'We buy houses as is for cash and we can close');
    expect(t.position).toBe(tokenIndexAfter('and we can close'));
  });

  it('goes back when a line is re-read, but only on strong evidence', () => {
    const t = new SpeechTracker(model.tokens);
    let heard = speak(t, [], 'If you own a house in Lawton that needs work you dont have to fix it before you sell');
    const after = t.position;
    heard = speak(t, heard, 'if you own a house');
    expect(t.position).toBeLessThan(after);
    expect(t.position).toBe(tokenIndexAfter('if you own a house'));
  });

  it('ignores words heard before a manual move', () => {
    const t = new SpeechTracker(model.tokens);
    const heard = speak(t, [], "Hi I'm Andy with Windhaven Home Buyers");
    const target = tokenIndexAfter('there are no agent commissions');
    t.setPosition(target, heard.length);
    t.update(heard);
    expect(t.position).toBe(target);
    speak(t, heard, 'no repairs and no showings');
    expect(t.position).toBe(tokenIndexAfter('no showings'));
  });

  it('is stable when the recognizer rewrites interim text', () => {
    const t = new SpeechTracker(model.tokens);
    const base = normalizeSpoken("Hi I'm Andy with Windhaven Home");
    t.update(base);
    const pos = t.position;
    t.update([...base.slice(0, -1), 'hum']); // interim revision
    t.update(base);
    expect(t.position).toBe(pos);
  });

  it('recovers after losing the speaker', () => {
    const t = new SpeechTracker(model.tokens);
    let heard = speak(t, [], "Hi I'm Andy with Windhaven Home Buyers");
    heard = speak(t, heard, 'so today I want to tell you a little bit about how our process actually works okay');
    expect(t.lost).toBe(true);
    heard = speak(t, heard, 'call us today for a fair cash offer');
    expect(t.lost).toBe(false);
    expect(t.position).toBe(tokenIndexAfter('fair cash offer'));
  });

  it('maps positions back to display words', () => {
    const pos = tokenIndexAfter('as little as 14');
    expect(model.words[wordAtToken(model, pos)].text).toBe('days.');
  });
});

describe('SpeechTracker under noisy recognition', () => {
  // Deterministic PRNG so failures reproduce.
  function rng(seed: number) {
    return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  }
  const JUNK = ['blue', 'carpet', 'yeah', 'monday', 'rocket', 'okay', 'so'];

  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
    it(`follows a full read with 15% errors and drops (seed ${seed})`, () => {
      const rand = rng(seed);
      const t = new SpeechTracker(model.tokens);
      const heard: string[] = [];
      let maxLead = 0;
      for (let k = 0; k < scriptTokens.length; k++) {
        const r = rand();
        if (r < 0.07) { /* recognizer dropped the word */ }
        else if (r < 0.15) heard.push(JUNK[Math.floor(rand() * JUNK.length)]);
        else heard.push(scriptTokens[k]);
        if (rand() < 0.05) heard.push(JUNK[Math.floor(rand() * JUNK.length)]); // improvised word
        t.update([...heard]);
        maxLead = Math.max(maxLead, t.position - (k + 1));
      }
      expect(maxLead).toBeLessThanOrEqual(2); // never runs ahead of the speaker
      expect(t.position).toBeGreaterThanOrEqual(scriptTokens.length - 4); // and keeps up
    });
  }
});
