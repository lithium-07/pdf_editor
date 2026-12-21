import { describe, it, expect } from 'vitest';
import {
  rotateAnnotations, deletePageAnnotations, reorderPageAnnotations,
  duplicatePageAnnotations, insertBlankPageAnnotations, cloneAnnotation, bounds,
} from './annotations';

const size = { width: 600, height: 800 };
const hl = { id: 'h', type: 'highlight', x: 10, y: 20, width: 100, height: 30 };
const txt = { id: 't', type: 'text', x: 50, y: 60, width: 80, height: 20, text: 'hi', fontSize: 16 };
const ink = { id: 'i', type: 'ink', points: [[0, 0], [10, 5]] };

describe('rotateAnnotations', () => {
  it('rotates a box clockwise with the page', () => {
    const [r] = rotateAnnotations([hl], size, 90);
    // (x, y) -> (H - y, x): the box's top-left becomes its top-right.
    expect(r).toMatchObject({ x: 800 - 20 - 30, y: 10, width: 30, height: 100 });
  });

  it('rotates counter-clockwise as three clockwise turns', () => {
    const [r] = rotateAnnotations([hl], size, -90);
    // (x, y) -> (y, W - x)
    expect(r).toMatchObject({ x: 20, y: 600 - 10 - 100, width: 30, height: 100 });
  });

  it('keeps text upright and the same size, moving its centre', () => {
    const [r] = rotateAnnotations([txt], size, 90);
    expect(r.width).toBe(80);
    expect(r.height).toBe(20);
    const cx = 50 + 40;
    const cy = 60 + 10;
    expect(r.x + 40).toBeCloseTo(800 - cy);
    expect(r.y + 10).toBeCloseTo(cx);
  });

  it('maps every point of a stroke', () => {
    const [r] = rotateAnnotations([ink], size, 90);
    expect(r.points).toEqual([[800, 0], [795, 10]]);
  });

  it('four clockwise turns are the identity', () => {
    let anns = [hl, txt, ink];
    let s = size;
    for (let i = 0; i < 4; i++) {
      anns = rotateAnnotations(anns, s, 90);
      s = { width: s.height, height: s.width };
    }
    expect(anns[0]).toMatchObject({ x: 10, y: 20, width: 100, height: 30 });
    expect(anns[1].x).toBeCloseTo(50);
    expect(anns[1].y).toBeCloseTo(60);
    expect(anns[2].points).toEqual(ink.points);
  });
});

describe('page operations', () => {
  const pages = [[hl], [], [txt]];

  it('deletes pages', () => {
    expect(deletePageAnnotations(pages, [1])).toEqual([[hl], [txt]]);
    expect(deletePageAnnotations(pages, [0, 2])).toEqual([[]]);
  });

  it('reorders pages and gives repeated pages fresh ids', () => {
    const out = reorderPageAnnotations(pages, [2, 0, 0]);
    expect(out[0]).toEqual([txt]);
    expect(out[1]).toEqual([hl]);
    expect(out[2][0]).toMatchObject({ type: 'highlight', x: 10 });
    expect(out[2][0].id).not.toBe('h');
  });

  it('duplicates a page after itself with new ids', () => {
    const out = duplicatePageAnnotations(pages, 0);
    expect(out).toHaveLength(4);
    expect(out[1][0]).toMatchObject({ type: 'highlight', x: 10 });
    expect(out[1][0].id).not.toBe('h');
    expect(out[2]).toEqual([]);
  });

  it('inserts a blank page', () => {
    expect(insertBlankPageAnnotations(pages, 1)).toEqual([[hl], [], [], [txt]]);
  });
});

describe('helpers', () => {
  it('clones with an offset and a new id', () => {
    const c = cloneAnnotation(ink, 5, 5);
    expect(c.id).not.toBe('i');
    expect(c.points).toEqual([[5, 5], [15, 10]]);
  });

  it('computes bounds for point shapes', () => {
    expect(bounds(ink)).toEqual({ x: 0, y: 0, width: 10, height: 5 });
  });
});
