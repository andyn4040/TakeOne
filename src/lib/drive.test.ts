import { describe, expect, it } from 'vitest';
import { highestTake, leadingNumber, renderName, withoutNumber } from './drive';

const PROJECT = '{num} - ({series}) {title}';
const CLIP = '{num} - {title} - Take {take}';

describe('Drive naming', () => {
  it('renders project folders with and without a series', () => {
    expect(renderName(PROJECT, { num: 1, digits: 3, series: 'Seller Tips', title: 'Lawton intro' }))
      .toBe('001 - (Seller Tips) Lawton intro');
    expect(renderName(PROJECT, { num: 12, digits: 3, title: 'Lawton intro' })).toBe('012 - Lawton intro');
    expect(renderName('{num} - {series} - {title}', { num: 7, digits: 3, title: 'X' })).toBe('007 - X');
  });

  it('renders clip names and strips path separators', () => {
    expect(renderName(CLIP, { num: 12, digits: 3, title: 'Before/after', take: 3 })).toBe('012 - Before-after - Take 03');
  });

  it('reads existing numbering', () => {
    expect(leadingNumber('041 - (Series) Title')).toBe(41);
    expect(leadingNumber('Misc')).toBeNull();
    expect(withoutNumber('012 - Lawton intro')).toBe('lawton intro');
    expect(withoutNumber(renderName(PROJECT, { num: 0, digits: 3, title: 'Lawton intro' }))).toBe('lawton intro');
  });

  it('finds the next take from files already in Raw Clips', () => {
    const parts = { num: 12, digits: 3, title: 'Lawton intro' };
    const files = ['012 - Lawton intro - Take 01.mp4', '012 - Lawton intro - Take 04.mp4', 'IMG_2231.MOV', '012 - Other - Take 09.mp4'];
    expect(highestTake(files, CLIP, parts)).toBe(4);
    expect(highestTake([], CLIP, parts)).toBe(0);
  });
});
