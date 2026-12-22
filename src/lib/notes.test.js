import { describe, it, expect } from 'vitest';
import { PDFDocument, degrees } from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { exportPdf } from './exportPdf';
import { extractNotes } from './pdfOps';
import { viewToPdf, pdfToView } from './geometry';

const STANDARD_FONTS = new URL('../../node_modules/pdfjs-dist/standard_fonts/', import.meta.url).pathname;

let n = 0;
const makeId = () => `n${++n}`;

describe('pdfToView', () => {
  it('inverts viewToPdf for every rotation and an offset crop box', () => {
    const box = { x: 10, y: 20, width: 300, height: 500 };
    for (const r of [0, 90, 180, 270]) {
      const p = { x: 37, y: 81 };
      const back = pdfToView(viewToPdf(p, box, r), box, r);
      expect(back.x).toBeCloseTo(p.x);
      expect(back.y).toBeCloseTo(p.y);
    }
  });
});

describe('sticky notes', () => {
  async function twoPages() {
    const doc = await PDFDocument.create();
    doc.addPage([600, 800]);
    doc.addPage([600, 800]).setRotation(degrees(90));
    return doc.save();
  }
  const note = (x, y, extra = {}) => ({ id: makeId(), type: 'note', x, y, width: 22, height: 22, text: 'Check this ✓', author: 'Ada', color: '#60a5fa', ...extra });

  it('are written as PDF Text annotations that viewers understand', async () => {
    const out = await exportPdf(await twoPages(), [[note(100, 50)], []]);
    const pdf = await pdfjs.getDocument({ data: out.slice(), verbosity: 0, standardFontDataUrl: STANDARD_FONTS }).promise;
    const [a] = await (await pdf.getPage(1)).getAnnotations();
    expect(a.subtype).toBe('Text');
    expect(a.contentsObj.str).toBe('Check this ✓');
    expect(a.titleObj.str).toBe('Ada');
    // Top-left of the icon at view (100, 50) -> PDF (100, 750).
    expect(a.rect.map(Math.round)).toEqual([100, 728, 122, 750]);
  });

  it('come back as editable notes in the same place, on rotated pages too', async () => {
    const original = [[note(100, 50)], [note(300, 120, { text: 'Rotated page', color: '#f472b6' })]];
    const out = await exportPdf(await twoPages(), original);
    const { bytes, notes } = await extractNotes(out, makeId);
    expect(notes[0]).toHaveLength(1);
    expect(notes[1]).toHaveLength(1);
    for (const [i, got] of [[0, notes[0][0]], [1, notes[1][0]]]) {
      const want = original[i][0];
      expect(got.x).toBeCloseTo(want.x, 0);
      expect(got.y).toBeCloseTo(want.y, 0);
      expect(got.text).toBe(want.text);
      expect(got.author).toBe('Ada');
      expect(got.color).toBe(want.color);
    }
    // The comments are gone from the file itself, so they are not shown twice.
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPages().every(p => (p.node.Annots()?.size() ?? 0) === 0)).toBe(true);
  });

  it('leaves a PDF without notes untouched', async () => {
    const input = await twoPages();
    const { bytes, notes } = await extractNotes(input, makeId);
    expect(notes).toBeNull();
    expect(bytes).toBe(input);
  });
});
