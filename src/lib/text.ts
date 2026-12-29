export function wordCount(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

/** Reading time at 150 words a minute, as a clock: "0:25", "2:10". */
export function readTime(text: string): string {
  const secs = Math.round((wordCount(text) / 150) * 60);
  return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
}

export function catalogNo(n: number): string {
  return 'No. ' + String(n).padStart(3, '0');
}
