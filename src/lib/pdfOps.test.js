import { describe, it, expect, beforeAll } from 'vitest';
import { PDFDocument, StandardFonts, degrees } from 'pdf-lib';
import {
  reorderPages, insertBlankPage, rotatePages, deletePages, listFormFields, setFormFieldValue,
  openPdf, PdfLoadError, mergePDFs, splitPDF, extractPages,
} from './pdfOps';

let source; // 3 pages, widths 100/200/300 identify them
let form;

beforeAll(async () => {
  const doc = await PDFDocument.create();
  [100, 200, 300].forEach(w => doc.addPage([w, 400]));
  source = await doc.save();

  const f = await PDFDocument.create();
  const page = f.addPage([400, 400]);
  const helv = await f.embedFont(StandardFonts.Helvetica);
  const fm = f.getForm();
  fm.createTextField('name').addToPage(page, { x: 20, y: 300, width: 200, height: 24, font: helv });
  fm.createCheckBox('agree').addToPage(page, { x: 20, y: 250, width: 16, height: 16 });
  const dd = fm.createDropdown('color');
  dd.addOptions(['Red', 'Green']);
  dd.addToPage(page, { x: 20, y: 200, width: 120, height: 24, font: helv });
  const rg = fm.createRadioGroup('size');
  rg.addOptionToPage('S', page, { x: 20, y: 150, width: 14, height: 14 });
  rg.addOptionToPage('L', page, { x: 60, y: 150, width: 14, height: 14 });
  form = await f.save();
});

const widths = async bytes => (await PDFDocument.load(bytes)).getPages().map(p => p.getWidth());

describe('page operations', () => {
  it('reorders by moving pages', async () => {
    const out = await reorderPages(source, [2, 0, 1]);
    expect(await widths(out)).toEqual([300, 100, 200]);
    expect(out.length).toBeLessThan(source.length * 1.5);
  });

  it('duplicates when an index repeats', async () => {
    expect(await widths(await reorderPages(source, [0, 0, 1, 2]))).toEqual([100, 100, 200, 300]);
  });

  it('inserts a blank page sized like the page before it', async () => {
    const out = await insertBlankPage(source, 2);
    expect(await widths(out)).toEqual([100, 200, 200, 300]);
  });

  it('inserted page after a rotated page matches what the user sees', async () => {
    const rotated = await rotatePages(source, [{ pageIndex: 0, rotation: 90 }]);
    const doc = await PDFDocument.load(await insertBlankPage(rotated, 1));
    const p = doc.getPage(1);
    expect([p.getWidth(), p.getHeight()]).toEqual([400, 100]);
  });

  it('rotates left into a valid angle', async () => {
    const doc = await PDFDocument.load(await rotatePages(source, [{ pageIndex: 0, rotation: -90 }]));
    expect(doc.getPage(0).getRotation()).toEqual(degrees(270));
  });

  it('deletes pages', async () => {
    expect(await widths(await deletePages(source, [0, 2]))).toEqual([200]);
  });

  it('merges, splits and extracts', async () => {
    const merged = await mergePDFs([source, source]);
    expect(await widths(merged)).toEqual([100, 200, 300, 100, 200, 300]);
    const parts = await splitPDF(merged, [{ start: 0, end: 1 }, { start: 4, end: 5 }]);
    expect(await widths(parts[0].bytes)).toEqual([100, 200]);
    expect(await widths(parts[1].bytes)).toEqual([200, 300]);
    const ex = await extractPages(merged, [5, 0]);
    expect(await widths(ex.bytes)).toEqual([300, 100]);
  });
});

describe('errors', () => {
  it('explains files that are not PDFs', async () => {
    await expect(openPdf(new TextEncoder().encode('hello'))).rejects.toBeInstanceOf(PdfLoadError);
  });
});

describe('forms', () => {
  it('lists fields with their types and options', async () => {
    const fields = await listFormFields(form);
    expect(fields.map(f => [f.name, f.type])).toEqual([
      ['name', 'text'], ['agree', 'checkbox'], ['color', 'dropdown'], ['size', 'radio'],
    ]);
    expect(fields.find(f => f.name === 'color').options).toEqual(['Red', 'Green']);
  });

  it('fills every field type', async () => {
    let bytes = form;
    bytes = await setFormFieldValue(bytes, 'name', 'Ada Lovelace');
    bytes = await setFormFieldValue(bytes, 'agree', true);
    bytes = await setFormFieldValue(bytes, 'color', 'Green');
    bytes = await setFormFieldValue(bytes, 'size', 'L');
    const values = Object.fromEntries((await listFormFields(bytes)).map(f => [f.name, f.value]));
    expect(values).toEqual({ name: 'Ada Lovelace', agree: true, color: 'Green', size: 'L' });
  });

  it('returns no fields for a plain PDF', async () => {
    expect(await listFormFields(source)).toEqual([]);
  });
});
