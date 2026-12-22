import { describe, it, expect } from 'vitest';
import { PDFDocument, StandardFonts, PDFRawStream, PDFString, PDFHexString, degrees, decodePDFRawStream } from 'pdf-lib';
import { applyRedactions, collectGarbage, hasRedactions, redactionsByPage } from './redact';

// A 1×1 PNG stands in for the rendered page.
const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='), c => c.charCodeAt(0));
const renderPage = async () => ({ bytes: PNG, type: 'png' });

const latin1 = bytes => new TextDecoder('latin1').decode(bytes);
const hex = s => [...s].map(c => c.charCodeAt(0).toString(16).padStart(2, '0')).join('');

// Does `word` appear anywhere in the file: in any stream (decoded) or string?
async function fileContains(bytes, word) {
  const doc = await PDFDocument.load(bytes);
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    let text = '';
    if (obj instanceof PDFRawStream) {
      try { text = latin1(decodePDFRawStream(obj).decode()); } catch { text = ''; }
      text += obj.dict.toString();
    } else {
      text = obj.toString();
    }
    const low = text.toLowerCase();
    if (text.includes(word) || low.includes(hex(word))) return true;
    if (obj instanceof PDFString || obj instanceof PDFHexString) { if (obj.decodeText().includes(word)) return true; }
  }
  // Also scan the raw bytes, which covers anything left uncompressed.
  return latin1(bytes).includes(word);
}

async function sample() {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const p1 = doc.addPage([600, 800]);
  p1.drawText('PUBLIC heading', { x: 50, y: 700, size: 20, font });
  const p2 = doc.addPage([600, 800]);
  p2.drawText('The SWORDFISH code', { x: 50, y: 700, size: 20, font });
  const form = doc.getForm();
  const secret = form.createTextField('secretField');
  secret.setText('TOPSECRETVALUE');
  secret.addToPage(p2, { x: 50, y: 500, width: 200, height: 24 });
  const kept = form.createTextField('keptField');
  kept.setText('kept value');
  kept.addToPage(p1, { x: 50, y: 500, width: 200, height: 24 });
  return doc.save();
}

describe('redaction', () => {
  it('finds redaction boxes per page', () => {
    const pages = [[{ type: 'rect', x: 0, y: 0, width: 5, height: 5 }], [{ type: 'redact', id: 'a', x: 1, y: 2, width: 3, height: 4 }]];
    expect(hasRedactions(pages)).toBe(true);
    expect([...redactionsByPage(pages)]).toEqual([[1, [{ x: 1, y: 2, width: 3, height: 4 }]]]);
    expect(hasRedactions([[], []])).toBe(false);
  });

  it('removes the redacted page content from the file and keeps the other pages', async () => {
    const input = await sample();
    expect(await fileContains(input, 'SWORDFISH')).toBe(true);
    expect(await fileContains(input, 'TOPSECRETVALUE')).toBe(true);

    const pages = [[], [{ type: 'redact', id: 'r', x: 40, y: 80, width: 300, height: 40 }]];
    const { bytes, pages: done } = await applyRedactions(input, pages, { renderPage });
    expect(done).toEqual([1]);
    expect(await fileContains(bytes, 'SWORDFISH')).toBe(false);
    expect(await fileContains(bytes, 'TOPSECRETVALUE')).toBe(false);
    expect(await fileContains(bytes, 'PUBLIC')).toBe(true);

    const out = await PDFDocument.load(bytes);
    expect(out.getPageCount()).toBe(2);
    expect(out.getForm().getFields().map(f => f.getName())).toEqual(['keptField']);
    expect(out.getPage(1).getSize()).toEqual({ width: 600, height: 800 });
    expect(out.getPage(1).node.Annots()?.size() ?? 0).toBe(0);
  });

  it('keeps a rotated page the way it looked', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([600, 800]);
    page.setRotation(degrees(90));
    const { bytes } = await applyRedactions(await doc.save(), [[{ type: 'redact', x: 0, y: 0, width: 10, height: 10 }]], { renderPage });
    const out = (await PDFDocument.load(bytes)).getPage(0);
    expect(out.getRotation().angle).toBe(0);
    expect(out.getSize()).toEqual({ width: 800, height: 600 });
  });

  it('leaves a document without redactions alone', async () => {
    const input = await sample();
    const { bytes, pages } = await applyRedactions(input, [[], []], { renderPage });
    expect(bytes).toBe(input);
    expect(pages).toEqual([]);
  });

  it('collects objects nothing refers to', async () => {
    const doc = await PDFDocument.create();
    doc.addPage();
    doc.context.register(doc.context.obj({ Orphan: true }));
    const reloaded = await PDFDocument.load(await doc.save());
    expect(collectGarbage(reloaded)).toBeGreaterThanOrEqual(1);
  });
});
