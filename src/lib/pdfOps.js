// Document operations on PDF bytes with pdf-lib. Each takes bytes and returns
// new bytes; nothing here touches the DOM, so it runs in tests too.
import {
  PDFDocument, degrees, PDFTextField, PDFCheckBox, PDFDropdown, PDFRadioGroup, PDFOptionList,
} from 'pdf-lib';
import { pageViewSize, visibleBox } from './geometry';
import { takeNotes } from './notes';

export class PdfLoadError extends Error {}

export async function openPdf(bytes) {
  try {
    return await PDFDocument.load(bytes);
  } catch (err) {
    if (/encrypted/i.test(err?.message || '')) {
      throw new PdfLoadError('This PDF is password-protected. Remove the password in another app, then open it here.');
    }
    throw new PdfLoadError('This file could not be read as a PDF. It may be damaged.');
  }
}

export async function getPDFInfo(pdfBytes) {
  const pdfDoc = await openPdf(pdfBytes);
  return {
    pageCount: pdfDoc.getPageCount(),
    title: pdfDoc.getTitle(),
    author: pdfDoc.getAuthor(),
  };
}

// Move the sticky-note comments out of the PDF and into editable note
// annotations. `notes` is one list per page, or null if there were none.
export async function extractNotes(pdfBytes, makeId) {
  const pdfDoc = await openPdf(pdfBytes);
  const notes = takeNotes(pdfDoc, makeId);
  if (!notes) return { bytes: pdfBytes, notes: null };
  return { bytes: await pdfDoc.save(), notes };
}

export async function getPageViewSizes(pdfBytes) {
  const pdfDoc = await openPdf(pdfBytes);
  return pdfDoc.getPages().map(pageViewSize);
}

export async function mergePDFs(pdfBytesArray) {
  const mergedPdf = await PDFDocument.create();
  for (const pdfBytes of pdfBytesArray) {
    const pdf = await openPdf(pdfBytes);
    const pages = await mergedPdf.copyPages(pdf, pdf.getPageIndices());
    pages.forEach(page => mergedPdf.addPage(page));
  }
  return mergedPdf.save();
}

export async function splitPDF(pdfBytes, ranges) {
  const sourcePdf = await openPdf(pdfBytes);
  const results = [];
  for (const range of ranges) {
    const newPdf = await PDFDocument.create();
    const pageIndices = [];
    for (let i = range.start; i <= range.end; i++) pageIndices.push(i);
    const pages = await newPdf.copyPages(sourcePdf, pageIndices);
    pages.forEach(page => newPdf.addPage(page));
    results.push({
      name: range.name || `pages_${range.start + 1}_to_${range.end + 1}.pdf`,
      bytes: await newPdf.save(),
    });
  }
  return results;
}

export async function extractPages(pdfBytes, pageIndices, name) {
  const sourcePdf = await openPdf(pdfBytes);
  const newPdf = await PDFDocument.create();
  const pages = await newPdf.copyPages(sourcePdf, pageIndices);
  pages.forEach(page => newPdf.addPage(page));
  return { name: name || 'extracted_pages.pdf', bytes: await newPdf.save() };
}

export async function rotatePages(pdfBytes, pageRotations) {
  const pdfDoc = await openPdf(pdfBytes);
  const pages = pdfDoc.getPages();
  for (const { pageIndex, rotation } of pageRotations) {
    if (pageIndex < pages.length) {
      const page = pages[pageIndex];
      const currentRotation = page.getRotation().angle;
      page.setRotation(degrees((((currentRotation + rotation) % 360) + 360) % 360));
    }
  }
  return pdfDoc.save();
}

export async function deletePages(pdfBytes, pageIndicesToDelete) {
  const pdfDoc = await openPdf(pdfBytes);
  const sorted = [...pageIndicesToDelete].sort((a, b) => b - a);
  for (const index of sorted) pdfDoc.removePage(index);
  return pdfDoc.save();
}

// `newOrder` lists source page indices; repeating one duplicates that page.
// Pages are moved, not copied, so the file does not grow and form fields stay
// attached; only the extra copies of a duplicated page are copied.
export async function reorderPages(pdfBytes, newOrder) {
  const pdfDoc = await openPdf(pdfBytes);
  const pages = pdfDoc.getPages();
  const seen = new Set();
  const repeats = newOrder.filter(i => (seen.has(i) ? true : (seen.add(i), false)));
  const copies = repeats.length ? await pdfDoc.copyPages(pdfDoc, repeats) : [];
  const ordered = [];
  seen.clear();
  for (const i of newOrder) {
    if (seen.has(i)) ordered.push(copies.shift());
    else { seen.add(i); ordered.push(pages[i]); }
  }
  for (let i = pages.length - 1; i >= 0; i--) pdfDoc.removePage(i);
  ordered.forEach(p => pdfDoc.addPage(p));
  return pdfDoc.save();
}

// Insert a blank page at `index` the same size as the page it follows.
export async function insertBlankPage(pdfBytes, index) {
  const pdfDoc = await openPdf(pdfBytes);
  const ref = pdfDoc.getPage(Math.max(0, Math.min(index - 1, pdfDoc.getPageCount() - 1)));
  const size = pageViewSize(ref);
  pdfDoc.insertPage(index, [size.width, size.height]);
  return pdfDoc.save();
}

export async function getPageBoxes(pdfBytes) {
  const pdfDoc = await openPdf(pdfBytes);
  return pdfDoc.getPages().map(p => ({ box: visibleBox(p), rotation: p.getRotation().angle }));
}

// ---- forms -----------------------------------------------------------------

export async function listFormFields(pdfBytes) {
  const pdfDoc = await openPdf(pdfBytes);
  let fields;
  try {
    fields = pdfDoc.getForm().getFields();
  } catch {
    return [];
  }
  const out = [];
  for (const f of fields) {
    const base = { name: f.getName(), readOnly: f.isReadOnly() };
    try {
      if (f instanceof PDFTextField) out.push({ ...base, type: 'text', value: f.getText() || '', multiline: f.isMultiline(), maxLength: f.getMaxLength() });
      else if (f instanceof PDFCheckBox) out.push({ ...base, type: 'checkbox', value: f.isChecked() });
      else if (f instanceof PDFDropdown) out.push({ ...base, type: 'dropdown', value: f.getSelected()[0] || '', options: f.getOptions() });
      else if (f instanceof PDFOptionList) out.push({ ...base, type: 'dropdown', value: f.getSelected()[0] || '', options: f.getOptions() });
      else if (f instanceof PDFRadioGroup) out.push({ ...base, type: 'radio', value: f.getSelected() || '', options: f.getOptions() });
    } catch {
      // Malformed field: skip it rather than failing the whole form.
    }
  }
  return out;
}

export async function setFormFieldValue(pdfBytes, name, value) {
  const pdfDoc = await openPdf(pdfBytes);
  const form = pdfDoc.getForm();
  const f = form.getField(name);
  if (f instanceof PDFTextField) f.setText(value || undefined);
  else if (f instanceof PDFCheckBox) (value ? f.check() : f.uncheck());
  else if (f instanceof PDFDropdown || f instanceof PDFOptionList) (value ? f.select(value) : f.clear());
  else if (f instanceof PDFRadioGroup) (value ? f.select(value) : f.clear());
  return pdfDoc.save();
}
