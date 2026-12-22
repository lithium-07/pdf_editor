import { describe, it, expect } from 'vitest';
import { PDFDocument, StandardFonts, degrees } from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { buildPageText, findInText, rectsForRange, rectsInBox, mergeLineRects } from './textIndex';

const STANDARD_FONTS = new URL('../../node_modules/pdfjs-dist/standard_fonts/', import.meta.url).pathname;

let helvetica;
async function pageText(build) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  helvetica = font;
  build(doc, font);
  const bytes = await doc.save();
  const pdf = await pdfjs.getDocument({ data: bytes, verbosity: 0, standardFontDataUrl: STANDARD_FONTS }).promise;
  const out = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const tc = await page.getTextContent();
    out.push(buildPageText(tc.items, tc.styles, page.getViewport({ scale: 1 }).transform));
  }
  return out;
}

describe('findInText', () => {
  it('finds every match, ignoring case and treating line breaks as spaces', () => {
    expect(findInText('Foo bar\nfoo BAR', 'foo')).toEqual([{ start: 0, end: 3 }, { start: 8, end: 11 }]);
    expect(findInText('Foo bar\nfoo BAR', 'bar foo')).toEqual([{ start: 4, end: 11 }]);
    expect(findInText('Foo', 'foo', { caseSensitive: true })).toEqual([]);
    expect(findInText('abc', '   ')).toEqual([]);
  });
});

describe('text geometry', () => {
  it('places a match where the text was drawn', async () => {
    const [page] = await pageText((doc, font) => {
      const p = doc.addPage([600, 800]);
      p.drawText('Hello world', { x: 100, y: 700, size: 20, font });
    });
    const [m] = findInText(page.text, 'Hello world');
    const [r] = rectsForRange(page, m.start, m.end);
    // Baseline at view y = 800 - 700 = 100; the box spans ascent above it.
    expect(r.x).toBeCloseTo(100, 0);
    expect(r.y).toBeLessThan(100);
    expect(r.y + r.height).toBeGreaterThan(100);
    expect(r.width).toBeCloseTo(helvetica.widthOfTextAtSize('Hello world', 20), 0);
  });

  it('follows page rotation into view space', async () => {
    const [page] = await pageText((doc, font) => {
      const p = doc.addPage([600, 800]);
      p.drawText('Rotated', { x: 100, y: 700, size: 20, font });
      p.setRotation(degrees(90));
    });
    const [m] = findInText(page.text, 'rotated');
    const [r] = rectsForRange(page, m.start, m.end);
    // Rotated 90° clockwise, the view is 800 wide; PDF (x, y) -> view (y, x).
    expect(r.x).toBeGreaterThan(680);
    expect(r.x).toBeLessThan(720);
    expect(r.y).toBeCloseTo(100, 0);
    expect(r.height).toBeGreaterThan(r.width);
  });

  it('snaps a dragged box to the characters it covers', async () => {
    const [page] = await pageText((doc, font) => {
      const p = doc.addPage([600, 800]);
      p.drawText('First line of text', { x: 50, y: 700, size: 20, font });
      p.drawText('Second line', { x: 50, y: 660, size: 20, font });
    });
    // A thin box across the middle of the first line only.
    const rects = rectsInBox(page, { x: 40, y: 92, width: 400, height: 2 });
    expect(rects).toHaveLength(1);
    expect(rects[0].x).toBeCloseTo(50, 0);
    // A tall box over both lines gives one box per line.
    expect(rectsInBox(page, { x: 40, y: 80, width: 400, height: 60 })).toHaveLength(2);
    // Nothing under the box: nothing to snap to.
    expect(rectsInBox(page, { x: 40, y: 400, width: 400, height: 50 })).toEqual([]);
  });
});

describe('mergeLineRects', () => {
  it('joins touching boxes on one line and keeps separate lines apart', () => {
    const out = mergeLineRects([
      { x: 0, y: 10, width: 20, height: 10 },
      { x: 21, y: 10, width: 20, height: 10 },
      { x: 0, y: 30, width: 20, height: 10 },
    ]);
    expect(out).toEqual([{ x: 0, y: 10, width: 41, height: 10 }, { x: 0, y: 30, width: 20, height: 10 }]);
  });
});
