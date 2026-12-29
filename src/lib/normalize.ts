// Word normalization shared by the script and by recognized speech.
// Both sides go through the same function, so "$250,000" in the script and
// "250000" or "two hundred fifty thousand" from the recognizer end up as the
// same token sequence.

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

function below1000(n: number): string[] {
  const out: string[] = [];
  if (n >= 100) {
    out.push(ONES[Math.floor(n / 100)], 'hundred');
    n %= 100;
  }
  if (n >= 20) {
    out.push(TENS[Math.floor(n / 10)]);
    if (n % 10) out.push(ONES[n % 10]);
  } else if (n > 0) {
    out.push(ONES[n]);
  }
  return out;
}

export function numberToWords(n: number): string[] {
  if (!Number.isFinite(n) || n < 0 || n >= 1e12) return [String(n)];
  if (n === 0) return ['zero'];
  const out: string[] = [];
  const scales: [number, string][] = [[1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']];
  for (const [value, name] of scales) {
    if (n >= value) {
      out.push(...below1000(Math.floor(n / value)), name);
      n %= value;
    }
  }
  out.push(...below1000(n));
  return out;
}

function ordinalize(word: string): string {
  const special: Record<string, string> = {
    one: 'first', two: 'second', three: 'third', five: 'fifth', eight: 'eighth', nine: 'ninth', twelve: 'twelfth',
  };
  if (special[word]) return special[word];
  if (word.endsWith('y')) return word.slice(0, -1) + 'ieth';
  return word + 'th';
}

const SYMBOL_WORDS: Record<string, string> = { '&': 'and', '%': 'percent', '+': 'plus', '@': 'at' };

/** Turns one whitespace-free chunk of text into zero or more match tokens. */
export function normalizeChunk(chunk: string): string[] {
  let s = chunk.toLowerCase().replace(/[\u2018\u2019\u02bc]/g, "'");
  const tokens: string[] = [];
  const trailing: string[] = [];
  // Symbols that are spoken as words.
  if (/%$/.test(s.replace(/[^\w%]+$/, ''))) trailing.push('percent');
  if (s === '&' || s === '+' || s === '@') return [SYMBOL_WORDS[s]];
  s = s.replace(/[$€£%]/g, '');
  // Split on hyphens, slashes and dashes: "follow-up" -> follow, up.
  for (const part of s.split(/[-\u2013\u2014/]+/)) {
    const p = part.replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '');
    if (!p) continue;
    const ord = /^(\d+)(st|nd|rd|th)$/.exec(p);
    if (ord) {
      const words = numberToWords(parseInt(ord[1], 10));
      words[words.length - 1] = ordinalize(words[words.length - 1]);
      tokens.push(...words);
      continue;
    }
    const num = /^\d[\d,]*(\.\d+)?$/.test(p) ? p.replace(/,/g, '') : null;
    if (num) {
      const [whole, frac] = num.split('.');
      tokens.push(...numberToWords(parseInt(whole, 10)));
      if (frac) tokens.push('point', ...frac.split('').map((d) => ONES[+d]));
      continue;
    }
    const word = p.replace(/'/g, '').replace(/[^a-z0-9]/g, '');
    if (word) tokens.push(word);
  }
  return tokens.concat(trailing);
}

/** Hesitations recognizers sometimes emit; never evidence of script position. */
const FILLERS = new Set(['um', 'uh', 'er', 'ah', 'eh', 'hmm', 'mm', 'mhm', 'uhm', 'erm']);

export function normalizeSpoken(text: string): string[] {
  const out: string[] = [];
  for (const chunk of text.split(/\s+/)) {
    for (const t of normalizeChunk(chunk)) if (!FILLERS.has(t)) out.push(t);
  }
  return out;
}

/** Common words: matching one is weak evidence of where the speaker is. */
export const STOPWORDS = new Set(('a an the and or but so to of in on at for with by from as is are was were be ' +
  'been am it its this that these those i you he she we they me my your our their his her them us do does did ' +
  'not no yes if then than just about up out all can will would should could have has had what when where who ' +
  'how why which there here going get got like really very well oh okay').split(' '));
