import { describe, it, expect, beforeAll } from 'vitest';
import { PDFDocument, degrees, PDFName, PDFArray } from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { exportPdf, standardFontFor } from './exportPdf';
import { pdfFontId } from './pdfFonts';
import { viewToPdf, visibleBox, pageViewSize } from './geometry';
import { baselineOffset } from './textLayout';

const STANDARD_FONTS = new URL('../../node_modules/pdfjs-dist/standard_fonts/', import.meta.url).pathname;

const ROTATIONS = [0, 90, 180, 270];
// 1x1 red PNG
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==';

let source;

beforeAll(async () => {
  const doc = await PDFDocument.create();
  for (const r of ROTATIONS) {
    const page = doc.addPage([500, 700]);
    page.setCropBox(20, 30, 400, 600); // offset crop box exercises the origin math
    page.setRotation(degrees(r));
  }
  source = await doc.save();
});

async function openWithPdfjs(bytes) {
  return pdfjs.getDocument({ data: new Uint8Array(bytes), disableFontFace: true, useSystemFonts: false, standardFontDataUrl: STANDARD_FONTS }).promise;
}

describe('viewToPdf', () => {
  it('agrees with pdf.js viewports for every rotation', async () => {
    const lib = await PDFDocument.load(source);
    const js = await openWithPdfjs(source);
    for (let i = 0; i < ROTATIONS.length; i++) {
      const page = lib.getPage(i);
      const vp = (await js.getPage(i + 1)).getViewport({ scale: 1 });
      const size = pageViewSize(page);
      expect(size.width).toBeCloseTo(vp.width);
      expect(size.height).toBeCloseTo(vp.height);
      for (const pt of [{ x: 0, y: 0 }, { x: 37, y: 91 }, { x: size.width, y: size.height }]) {
        const mine = viewToPdf(pt, visibleBox(page), page.getRotation().angle);
        const [px, py] = vp.convertToPdfPoint(pt.x, pt.y);
        expect(mine.x).toBeCloseTo(px);
        expect(mine.y).toBeCloseTo(py);
      }
    }
  });
});

describe('exportPdf', () => {
  it('places text where it was drawn, upright, on rotated pages', async () => {
    const pages = ROTATIONS.map(() => [
      { id: 't', type: 'text', x: 40, y: 50, width: 100, height: 20, text: 'Hello', fontSize: 20, color: '#ff0000' },
    ]);
    const out = await exportPdf(source, pages);
    const js = await openWithPdfjs(out);
    for (let i = 0; i < ROTATIONS.length; i++) {
      const page = await js.getPage(i + 1);
      const vp = page.getViewport({ scale: 1 });
      const { items } = await page.getTextContent();
      const item = items.find(it => it.str === 'Hello');
      expect(item, `page ${i + 1}`).toBeTruthy();
      const m = pdfjs.Util.transform(vp.transform, item.transform);
      // Origin of the text run in view space = left edge, baseline.
      expect(m[4]).toBeCloseTo(40, 0);
      expect(m[5]).toBeCloseTo(50 + baselineOffset(20, 0), 0);
      // Upright: advancing along +x, glyphs pointing up (-y in view space).
      expect(m[0]).toBeGreaterThan(0);
      expect(Math.abs(m[1])).toBeLessThan(1e-6);
      expect(m[3]).toBeLessThan(0);
    }
  });

  it('writes multi-line text as separate lines', async () => {
    const out = await exportPdf(source, [[{ type: 'text', x: 10, y: 10, text: 'one\ntwo', fontSize: 12 }]]);
    const page = await (await openWithPdfjs(out)).getPage(1);
    const strs = (await page.getTextContent()).items.map(i => i.str);
    expect(strs).toContain('one');
    expect(strs).toContain('two');
  });

  it('drops characters standard fonts cannot encode instead of failing', async () => {
    const out = await exportPdf(source, [[{ type: 'text', x: 10, y: 10, text: 'ok ✓ 日本', fontSize: 12 }]]);
    const page = await (await openWithPdfjs(out)).getPage(1);
    const strs = (await page.getTextContent()).items.map(i => i.str).join('');
    expect(strs).toContain('ok');
  });

  it('uses the rasterizer for text standard fonts cannot encode', async () => {
    let called = 0;
    const out = await exportPdf(source, [[{ type: 'text', x: 10, y: 10, text: '日本', fontSize: 12 }]], {
      rasterizeText: async () => { called++; return { src: PNG, width: 30, height: 14 }; },
    });
    expect(called).toBe(1);
    const lib = await PDFDocument.load(out);
    const xobjects = lib.getPage(0).node.Resources().lookup(PDFName.of('XObject'));
    expect(xobjects.keys().length).toBe(1);
  });

  it('exports every shape type and embeds a reused image once', async () => {
    const anns = [
      { type: 'highlight', x: 10, y: 10, width: 50, height: 10, color: '#ffeb3b', opacity: 0.4 },
      { type: 'whiteout', x: 10, y: 30, width: 50, height: 10, fill: '#ffffff' },
      { type: 'rect', x: 10, y: 50, width: 50, height: 20, stroke: '#000000', strokeWidth: 2, fill: null },
      { type: 'ellipse', x: 10, y: 80, width: 50, height: 20, stroke: '#2563eb', strokeWidth: 2, fill: '#dbeafe' },
      { type: 'ink', points: [[10, 120], [20, 125], [30, 118]], stroke: '#dc2626', strokeWidth: 3 },
      { type: 'line', points: [[10, 140], [80, 140]], stroke: '#000000', strokeWidth: 1 },
      { type: 'arrow', points: [[10, 160], [80, 170]], stroke: '#000000', strokeWidth: 2 },
      { type: 'image', x: 100, y: 10, width: 40, height: 40, src: PNG },
      { type: 'image', x: 150, y: 10, width: 40, height: 40, src: PNG },
    ];
    const out = await exportPdf(source, [anns, anns]);
    const lib = await PDFDocument.load(out);
    expect(lib.getPageCount()).toBe(4);
    const xobjects = lib.getPage(0).node.Resources().lookup(PDFName.of('XObject'));
    const refs = new Set(xobjects.values().map(v => v.toString()));
    expect(xobjects.keys().length).toBe(2); // two placements...
    expect(refs.size).toBe(1); // ...of one embedded image
    // Content was appended to both annotated pages.
    for (const i of [0, 1]) {
      const contents = lib.getPage(i).node.Contents();
      expect(contents instanceof PDFArray ? contents.size() : 1).toBeGreaterThan(0);
    }
  });

  it('maps PDF document fonts to their matching standard font category on export', async () => {
    expect(standardFontFor({ fontFamily: pdfFontId('Georgia'), fontFallback: 'serif', bold: true, italic: false })).toBe('Times-Bold');
    expect(standardFontFor({ fontFamily: pdfFontId('Fira Code'), bold: false, italic: true })).toBe('Courier-Oblique');
    expect(standardFontFor({ fontFamily: pdfFontId('Calibri'), bold: false, italic: false })).toBe('Helvetica');

    const out = await exportPdf(source, [[
      { type: 'text', x: 20, y: 20, text: 'Matched font', fontSize: 18, fontFamily: pdfFontId('Times New Roman'), fontFallback: 'serif', bold: true },
    ]]);
    const page = await (await openWithPdfjs(out)).getPage(1);
    const strs = (await page.getTextContent()).items.map(i => i.str);
    expect(strs).toContain('Matched font');
  });

  it('returns an unchanged copy when there is nothing to export', async () => {
    const out = await exportPdf(source, [[], [], [], []]);
    expect((await PDFDocument.load(out)).getPageCount()).toBe(4);
  });
});
