import { describe, it, expect } from 'vitest';
import { PDFDocument, StandardFonts, degrees } from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { buildPageText, findInText, rectsForRange, rectsInBox, mergeLineRects, textStyleAt } from './textIndex';
import { pdfFontId } from './pdfFonts';

const STANDARD_FONTS = new URL('../../node_modules/pdfjs-dist/standard_fonts/', import.meta.url).pathname;

let helvetica;
async function pageText(build) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  helvetica = font;
  await build(doc, font);
  const bytes = await doc.save();
  const pdf = await pdfjs.getDocument({ data: bytes, verbosity: 0, standardFontDataUrl: STANDARD_FONTS }).promise;
  const out = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const tc = await page.getTextContent();
    await page.getOperatorList();
    const styles = {};
    for (const fn of Object.keys(tc.styles || {})) {
      const obj = page.commonObjs.has(fn) ? page.commonObjs.get(fn) : null;
      styles[fn] = { ...tc.styles[fn], pdfFontName: obj?.name || '' };
    }
    out.push(buildPageText(tc.items, styles, page.getViewport({ scale: 1 }).transform));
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

describe('textStyleAt', () => {
  it('samples font family, size, bold, and italic from nearby PDF text', async () => {
    const [page] = await pageText(async (doc) => {
      const hb = await doc.embedFont(StandardFonts.HelveticaBold);
      const ti = await doc.embedFont(StandardFonts.TimesRomanItalic);
      const p = doc.addPage([600, 800]);
      p.drawText('Big Heading', { x: 50, y: 700, size: 24, font: hb });
      p.drawText('Small body text', { x: 50, y: 600, size: 11, font: ti });
    });
    // Near the 24pt bold heading (view y ~ 100)
    expect(textStyleAt(page, { x: 90, y: 92 })).toEqual({
      fontSize: 24, fontFamily: pdfFontId('Helvetica'), fontFallback: 'sans', bold: true, italic: false,
    });
    // Same line to the right of the 11pt italic text (view y ~ 200)
    expect(textStyleAt(page, { x: 220, y: 196 })).toEqual({
      fontSize: 11, fontFamily: pdfFontId('Times New Roman'), fontFallback: 'serif', bold: false, italic: true,
    });
    // Far away in empty whitespace
    expect(textStyleAt(page, { x: 300, y: 500 })).toBeNull();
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
