// Browser helpers for images going into PDFs and pages coming out as images.
import { imagesToPdf, jpegOrientation, sniffImageType } from '../lib/images';
import { mergePDFs, getPDFInfo, extractNotes } from '../lib/pdfOps';
import { emptyPages } from '../lib/annotations';
import { loadPDFForRendering } from './pdfUtils';

import { isPdfFile, isImageFile } from './fileTypes';

function canvasToBytes(canvas, type, quality) {
  return new Promise((resolve, reject) => canvas.toBlob(async blob => {
    if (!blob) { reject(new Error('Could not encode the image')); return; }
    resolve(new Uint8Array(await blob.arrayBuffer()));
  }, type, quality));
}

// Decode with the browser, which also turns photos upright (EXIF orientation).
async function decode(file) {
  try {
    return await createImageBitmap(file);
  } catch {
    // SVG and a few others only decode through an <img>.
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 0);
    }
  }
}

async function redraw(file, type) {
  const source = await decode(file);
  const width = source.width || source.naturalWidth || 800;
  const height = source.height || source.naturalHeight || 800;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (type === 'image/jpeg') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, width, height); }
  ctx.drawImage(source, 0, 0, width, height);
  source.close?.();
  return canvasToBytes(canvas, type, 0.92);
}

// PNG or JPEG bytes for an image file, upright, ready for pdf-lib.
export async function imageFileForPdf(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniffImageType(bytes);
  try {
    if (type === 'png') return { bytes, type };
    if (type === 'jpg') return jpegOrientation(bytes) === 1 ? { bytes, type } : { bytes: await redraw(file, 'image/jpeg'), type: 'jpg' };
    return { bytes: await redraw(file, 'image/png'), type: 'png' };
  } catch {
    throw new Error(`${file.name} could not be read as an image.`);
  }
}

export async function imageFileToPdf(file) {
  return imagesToPdf([await imageFileForPdf(file)]);
}

/**
 * Turn the picked files (PDFs and images, in order) into one document.
 * Comments in the PDFs become note annotations.
 * @returns {{ bytes: Uint8Array, pages: Array<Array>, pageCount: number }}
 */
export async function filesToDocument(files, makeId) {
  const parts = [];
  let images = [];
  const flushImages = async () => {
    if (!images.length) return;
    const bytes = await imagesToPdf(images);
    parts.push({ bytes, pages: emptyPages(images.length) });
    images = [];
  };
  for (const file of files) {
    if (isPdfFile(file)) {
      await flushImages();
      const raw = new Uint8Array(await file.arrayBuffer());
      const info = await getPDFInfo(raw).catch(err => { throw new Error(`${file.name}: ${err.message}`); });
      const { bytes, notes } = await extractNotes(raw, makeId);
      parts.push({ bytes, pages: notes || emptyPages(info.pageCount) });
    } else if (isImageFile(file)) {
      images.push(await imageFileForPdf(file));
    } else {
      throw new Error(`${file.name} is not a PDF or an image.`);
    }
  }
  await flushImages();
  if (parts.length === 1) return { ...parts[0], pageCount: parts[0].pages.length };
  const bytes = await mergePDFs(parts.map(p => p.bytes));
  const pages = parts.flatMap(p => p.pages);
  return { bytes, pages, pageCount: pages.length };
}

/**
 * Render pages of a PDF to PNG or JPEG.
 * @returns {Promise<Array<{ page: number, bytes: Uint8Array }>>}
 */
export async function renderPagesToImages(pdfBytes, pageIndices, { format = 'png', dpi = 150, maxPixels = 40e6, onProgress } = {}) {
  const pdf = await loadPDFForRendering(pdfBytes);
  const type = format === 'jpg' ? 'image/jpeg' : 'image/png';
  const out = [];
  try {
    for (let n = 0; n < pageIndices.length; n++) {
      const index = pageIndices[n];
      onProgress?.(n, pageIndices.length);
      const page = await pdf.getPage(index + 1);
      const base = page.getViewport({ scale: 1 });
      const scale = Math.min(dpi / 72, Math.sqrt(maxPixels / (base.width * base.height)));
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport }).promise;
      out.push({ page: index, bytes: await canvasToBytes(canvas, type, 0.92) });
      canvas.width = 0;
    }
    onProgress?.(pageIndices.length, pageIndices.length);
  } finally {
    pdf.destroy();
  }
  return out;
}

export function downloadBlob(data, filename, type) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
