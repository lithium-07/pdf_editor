import { describe, it, expect } from 'vitest';
import { pageNumberAnnotations, watermarkAnnotations } from './stamps';
import { parsePageList } from './pageList';

const measure = ann => ({ width: ann.text.length * 5, height: ann.fontSize });
const sizes = [{ width: 600, height: 800 }, { width: 600, height: 800 }, { width: 800, height: 600 }];

describe('page numbers', () => {
  it('numbers every page in the chosen format and position', () => {
    const anns = pageNumberAnnotations(sizes, { format: 'pageOf', position: 'bottom-right', fontSize: 10, margin: 20 }, measure);
    expect(anns.map(a => a.text)).toEqual(['Page 1 of 3', 'Page 2 of 3', 'Page 3 of 3']);
    expect(anns[0].x).toBe(600 - 20 - 55);
    expect(anns[0].y).toBe(800 - 20 - 5);
    expect(anns[2].x).toBe(800 - 20 - 55); // landscape page uses its own width
  });

  it('can skip the cover page and start from another number', () => {
    const anns = pageNumberAnnotations(sizes, { format: 'slash', skipFirst: true, startAt: 1 }, measure);
    expect(anns[0]).toBeNull();
    expect(anns.slice(1).map(a => a.text)).toEqual(['1 / 2', '2 / 2']);
  });
});

describe('watermark', () => {
  it('centres the text on each page', () => {
    const [a] = watermarkAnnotations(sizes, { text: 'DRAFT', fontSize: 40 }, measure);
    expect(a.x).toBe((600 - 25) / 2);
    expect(a.y).toBe((800 - 40) / 2);
    expect(a.opacity).toBeGreaterThan(0);
  });
});

describe('parsePageList', () => {
  it('parses lists and open ranges', () => {
    expect(parsePageList('1-3, 5, 8-', 9)).toEqual([0, 1, 2, 4, 7, 8]);
    expect(parsePageList('3-1', 9)).toEqual([0, 1, 2]);
    expect(parsePageList('-2', 9)).toEqual([0, 1]);
    expect(parsePageList('20', 9)).toEqual([]);
    expect(parsePageList('a', 9)).toBeNull();
    expect(parsePageList('', 9)).toEqual([]);
  });
});
