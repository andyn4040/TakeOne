import { normalizeChunk } from './normalize';

export interface ScriptWord {
  text: string;
  paragraph: number;
  phrase: number;
  /** First match token of this word (equals the next word's when it has none, e.g. "—"). */
  tokenStart: number;
}

export interface ScriptLine {
  /** Word indexes [start, end). Empty for a blank line. */
  start: number;
  end: number;
}

export interface MatchToken {
  norm: string;
  word: number;
}

export interface ScriptModel {
  words: ScriptWord[];
  lines: ScriptLine[];
  tokens: MatchToken[];
  /** Word index where each paragraph starts. */
  paragraphStarts: number[];
  /** Word index where each phrase starts. */
  phraseStarts: number[];
}

const PHRASE_END = /[.!?;:\u2026\u2014]["'\u201d\u2019)\]]*$/;

/**
 * Parses script text into display words (line breaks and blank lines kept)
 * and the flat token sequence the matcher aligns speech against.
 * A phrase ends at sentence punctuation or at the end of a line; a paragraph
 * ends at a blank line.
 */
export function buildScriptModel(text: string): ScriptModel {
  const words: ScriptWord[] = [];
  const lines: ScriptLine[] = [];
  const tokens: MatchToken[] = [];
  const paragraphStarts: number[] = [];
  const phraseStarts: number[] = [];

  let paragraph = -1;
  let phrase = -1;
  let paragraphOpen = false;
  let phraseOpen = false;

  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    const chunks = raw.split(/\s+/).filter(Boolean);
    const start = words.length;
    if (chunks.length === 0) {
      paragraphOpen = false;
      phraseOpen = false;
      lines.push({ start, end: start });
      continue;
    }
    for (const chunk of chunks) {
      if (!paragraphOpen) {
        paragraph++;
        paragraphStarts.push(words.length);
        paragraphOpen = true;
        phraseOpen = false;
      }
      if (!phraseOpen) {
        phrase++;
        phraseStarts.push(words.length);
        phraseOpen = true;
      }
      const index = words.length;
      words.push({ text: chunk, paragraph, phrase, tokenStart: tokens.length });
      for (const norm of normalizeChunk(chunk)) tokens.push({ norm, word: index });
      if (PHRASE_END.test(chunk)) phraseOpen = false;
    }
    phraseOpen = false; // a line break ends a phrase
    lines.push({ start, end: words.length });
  }
  return { words, lines, tokens, paragraphStarts, phraseStarts };
}

/** Word that the token at `pos` belongs to; past the end means "after the last word". */
export function wordAtToken(model: ScriptModel, pos: number): number {
  if (pos >= model.tokens.length) return model.words.length;
  return model.tokens[Math.max(0, pos)].word;
}

export function tokenAtWord(model: ScriptModel, word: number): number {
  if (word >= model.words.length) return model.tokens.length;
  return model.words[Math.max(0, word)].tokenStart;
}
