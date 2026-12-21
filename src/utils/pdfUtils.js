import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
export * from '../lib/pdfOps';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

// pdf.js transfers the buffer it is given to its worker, which detaches it and
// leaves the caller holding an empty array. Always hand it a private copy so the
// app's own bytes stay usable for pdf-lib and for the next render.
export async function loadPDFForRendering(pdfBytes) {
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(pdfBytes).slice() });
  return loadingTask.promise;
}

// Render a page into a canvas at `scale` CSS pixels per PDF point, sharp on
// high-DPI screens. Cancels any render still running on the same canvas.
const activeRenders = new WeakMap();
export async function renderPageToCanvas(pdfDoc, pageNum, canvas, scale = 1.5, { hidpi = true } = {}) {
  activeRenders.get(canvas)?.cancel();
  const page = await pdfDoc.getPage(pageNum);
  const viewport = page.getViewport({ scale });
  const ratio = hidpi ? Math.min(window.devicePixelRatio || 1, 3) : 1;
  const target = document.createElement('canvas');
  target.width = Math.floor(viewport.width * ratio);
  target.height = Math.floor(viewport.height * ratio);
  const task = page.render({
    canvas: target,
    canvasContext: target.getContext('2d'),
    viewport,
    transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : undefined,
  });
  activeRenders.set(canvas, task);
  try {
    await task.promise;
  } catch (err) {
    if (err?.name === 'RenderingCancelledException') return null;
    throw err;
  } finally {
    if (activeRenders.get(canvas) === task) activeRenders.delete(canvas);
  }
  // Swap in the finished frame in one step so the page never flashes blank.
  canvas.width = target.width;
  canvas.height = target.height;
  canvas.style.width = `${viewport.width}px`;
  canvas.style.height = `${viewport.height}px`;
  canvas.getContext('2d').drawImage(target, 0, 0);
  return { width: viewport.width, height: viewport.height };
}

export function downloadPDF(pdfBytes, filename = 'document.pdf') {
  const blob = new Blob([pdfBytes], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export function openPdfInNewTab(pdfBytes) {
  const url = URL.createObjectURL(new Blob([pdfBytes], { type: 'application/pdf' }));
  window.open(url, '_blank');
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
