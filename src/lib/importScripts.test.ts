import { describe, expect, it } from 'vitest';
import { parseScripts } from './importScripts';

const SAMPLE = `# TakeOne scripts

Series list: First Texas Deal; It Broke

> How this file works.

## Our first Texas deal
Series: First Texas Deal

> Post after closing.

First line.

Second paragraph.



Third.

## No series here

Just words.

## Empty one
Series: It Broke

> only a note

## 676 credits
Series: Side Quest
On Christmas.
Series: this line is spoken, not a series
`;

describe('parseScripts', () => {
  const r = parseScripts(SAMPLE);

  it('reads each heading as a script and skips empty ones', () => {
    expect(r.scripts.map((s) => s.title)).toEqual(['Our first Texas deal', 'No series here', '676 credits']);
  });

  it('takes the series line under a heading, and leaves notes out of the body', () => {
    expect(r.scripts[0]).toEqual({ title: 'Our first Texas deal', series: 'First Texas Deal', body: 'First line.\n\nSecond paragraph.\n\nThird.' });
    expect(r.scripts[1].series).toBeUndefined();
  });

  it('only treats a Series: line as the series before the words start', () => {
    expect(r.scripts[2].series).toBe('Side Quest');
    expect(r.scripts[2].body).toBe('On Christmas.\nSeries: this line is spoken, not a series');
  });

  it('collects the series list plus any series only named on a script', () => {
    expect(r.series).toEqual(['First Texas Deal', 'It Broke', 'Side Quest']);
  });

  it('handles Windows line endings', () => {
    expect(parseScripts('## A\r\nSeries: B\r\n\r\nHello\r\n').scripts).toEqual([{ title: 'A', series: 'B', body: 'Hello' }]);
  });
});
