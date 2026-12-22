// True redaction. A page with redaction boxes is replaced by an image of
// itself with the boxes burned in, and every object the old page used (text,
// fonts, images, form fields, annotations) is deleted from the file, so nothing
// under a box can be recovered. Other pages are left untouched.
//
// Rasterising is done by the caller (`renderPage`), so this module stays free
// of the DOM and runs in tests.
import { PDFDocument, PDFName, PDFDict, PDFArray, PDFRef, PDFStream } from 'pdf-lib';
import { pageViewSize } from './geometry';

export function redactionsByPage(pages) {
  const out = new Map();
  (pages || []).forEach((list, i) => {
    const rects = (list || []).filter(a => a.type === 'redact' && a.width > 0 && a.height > 0)
      .map(({ x, y, width, height }) => ({ x, y, width, height }));
    if (rects.length) out.set(i, rects);
  });
  return out;
}

export function hasRedactions(pages) {
  return (pages || []).some(list => (list || []).some(a => a.type === 'redact'));
}

function removeFieldsOnPage(doc, page) {
  let form;
  try { form = doc.getForm(); } catch { return; }
  const annots = page.node.Annots();
  const onPage = new Set((annots ? annots.asArray() : []).map(r => (r instanceof PDFRef ? r.tag : null)).filter(Boolean));
  for (const field of form.getFields()) {
    let here = false;
    try {
      here = field.acroField.getWidgets().some(w => {
        const p = w.P();
        if (p instanceof PDFRef && p === page.ref) return true;
        const ref = doc.context.getObjectRef(w.dict);
        return ref ? onPage.has(ref.tag) : false;
      });
    } catch { /* malformed field: decide by its page reference only */ }
    if (!here) continue;
    try {
      form.removeField(field);
    } catch {
      // removeField needs every widget's page; fall back to unlisting the field.
      form.acroForm.removeField(field.acroField);
    }
  }
}

// Replace everything on the page with one image filling its visible area.
function rebuildPage(doc, page, image) {
  const { width, height } = pageViewSize(page);
  const node = page.node;
  for (const key of node.keys()) {
    const name = key.asString();
    if (name !== '/Type' && name !== '/Parent') node.delete(key);
  }
  // Set every inheritable entry explicitly so nothing comes back from the
  // parent page-tree node.
  const box = doc.context.obj([0, 0, width, height]);
  node.set(PDFName.of('MediaBox'), box);
  node.set(PDFName.of('CropBox'), box);
  node.set(PDFName.of('Rotate'), doc.context.obj(0));
  node.set(PDFName.of('Resources'), doc.context.obj({ Font: {}, XObject: {}, ExtGState: {} }));
  node.normalized = false;
  page.drawImage(image, { x: 0, y: 0, width, height });
}

/**
 * Delete every indirect object that the document no longer reaches from its
 * trailer. pdf-lib otherwise writes removed objects back out on save.
 */
export function collectGarbage(doc) {
  const { context } = doc;
  const seen = new Set();
  const stack = [];
  const visit = obj => {
    if (!obj) return;
    if (obj instanceof PDFRef) {
      if (seen.has(obj.tag)) return;
      seen.add(obj.tag);
      const target = context.lookup(obj);
      if (target) stack.push(target);
    } else if (obj instanceof PDFDict) {
      for (const [, v] of obj.entries()) visit(v);
    } else if (obj instanceof PDFArray) {
      for (const v of obj.asArray()) visit(v);
    } else if (obj instanceof PDFStream) {
      visit(obj.dict);
    }
  };
  const { Root, Info, Encrypt, ID } = context.trailerInfo;
  [Root, Info, Encrypt, ID].forEach(visit);
  while (stack.length) visit(stack.pop());
  let removed = 0;
  for (const [ref] of context.enumerateIndirectObjects()) {
    if (!seen.has(ref.tag)) { context.delete(ref); removed += 1; }
  }
  return removed;
}

/**
 * @param {Uint8Array} bytes  the exported document (annotations already drawn)
 * @param {Array<Array>} pages annotation lists; `redact` entries mark areas
 * @param {object} opts
 * @param {(pageIndex, rects) => Promise<{ bytes: Uint8Array, type: 'png'|'jpg' }>} opts.renderPage
 *        an image of the page in view space with `rects` filled black
 * @returns {Promise<{ bytes: Uint8Array, pages: number[] }>} the redacted pages
 */
export async function applyRedactions(bytes, pages, { renderPage }) {
  const byPage = redactionsByPage(pages);
  if (!byPage.size) return { bytes, pages: [] };
  const doc = await PDFDocument.load(bytes);
  const done = [];
  for (const [index, rects] of byPage) {
    if (index >= doc.getPageCount()) continue;
    const page = doc.getPage(index);
    const raster = await renderPage(index, rects);
    removeFieldsOnPage(doc, page);
    const image = raster.type === 'jpg' ? await doc.embedJpg(raster.bytes) : await doc.embedPng(raster.bytes);
    rebuildPage(doc, page, image);
    done.push(index);
  }
  // Tagged-PDF structure points into the old page content (and can hold its
  // text as alternate descriptions), so it cannot survive.
  doc.catalog.delete(PDFName.of('StructTreeRoot'));
  doc.catalog.delete(PDFName.of('MarkInfo'));

  // Save once so pdf-lib writes the new images, then reload and drop every
  // object the rebuilt pages no longer use.
  const clean = await PDFDocument.load(await doc.save());
  collectGarbage(clean);
  return { bytes: await clean.save(), pages: done };
}
