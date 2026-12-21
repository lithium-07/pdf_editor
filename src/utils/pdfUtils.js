import { PDFDocument, degrees } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

// Use local worker
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

// pdf.js transfers the buffer it is given to its worker, which detaches it and
// leaves the caller holding an empty array. Always hand it a private copy so the
// app's own bytes stay usable for pdf-lib and for the next render.
export async function loadPDFForRendering(pdfBytes) {
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(pdfBytes).slice() });
  return await loadingTask.promise;
}

export async function renderPageToCanvas(pdfDoc, pageNum, canvas, scale = 1.5) {
  const page = await pdfDoc.getPage(pageNum);
  const viewport = page.getViewport({ scale });
  
  canvas.height = viewport.height;
  canvas.width = viewport.width;
  
  const context = canvas.getContext('2d');
  await page.render({ canvasContext: context, viewport }).promise;
  return { width: viewport.width, height: viewport.height };
}

export async function mergePDFs(pdfBytesArray) {
  const mergedPdf = await PDFDocument.create();
  
  for (const pdfBytes of pdfBytesArray) {
    const pdf = await PDFDocument.load(pdfBytes);
    const pages = await mergedPdf.copyPages(pdf, pdf.getPageIndices());
    pages.forEach(page => mergedPdf.addPage(page));
  }
  
  return await mergedPdf.save();
}

export async function splitPDF(pdfBytes, ranges) {
  const sourcePdf = await PDFDocument.load(pdfBytes);
  const results = [];
  
  for (const range of ranges) {
    const newPdf = await PDFDocument.create();
    const pageIndices = [];
    
    for (let i = range.start; i <= range.end; i++) {
      pageIndices.push(i);
    }
    
    const pages = await newPdf.copyPages(sourcePdf, pageIndices);
    pages.forEach(page => newPdf.addPage(page));
    
    results.push({
      name: range.name || `pages_${range.start + 1}_to_${range.end + 1}.pdf`,
      bytes: await newPdf.save()
    });
  }
  
  return results;
}

export async function extractPages(pdfBytes, pageIndices) {
  const sourcePdf = await PDFDocument.load(pdfBytes);
  const results = [];
  
  for (const pageIndex of pageIndices) {
    const newPdf = await PDFDocument.create();
    const [page] = await newPdf.copyPages(sourcePdf, [pageIndex]);
    newPdf.addPage(page);
    
    results.push({
      name: `page_${pageIndex + 1}.pdf`,
      bytes: await newPdf.save()
    });
  }
  
  return results;
}

export async function rotatePages(pdfBytes, pageRotations) {
  const pdfDoc = await PDFDocument.load(pdfBytes);
  const pages = pdfDoc.getPages();
  
  for (const { pageIndex, rotation } of pageRotations) {
    if (pageIndex < pages.length) {
      const page = pages[pageIndex];
      const currentRotation = page.getRotation().angle;
      page.setRotation(degrees((((currentRotation + rotation) % 360) + 360) % 360));
    }
  }
  
  return await pdfDoc.save();
}

export async function deletePages(pdfBytes, pageIndicesToDelete) {
  const pdfDoc = await PDFDocument.load(pdfBytes);
  const sorted = [...pageIndicesToDelete].sort((a, b) => b - a);
  for (const index of sorted) {
    pdfDoc.removePage(index);
  }
  return await pdfDoc.save();
}

export async function reorderPages(pdfBytes, newOrder) {
  const sourcePdf = await PDFDocument.load(pdfBytes);
  const newPdf = await PDFDocument.create();
  
  for (const pageIndex of newOrder) {
    const [page] = await newPdf.copyPages(sourcePdf, [pageIndex]);
    newPdf.addPage(page);
  }
  
  return await newPdf.save();
}

export async function compressPDF(pdfBytes) {
  const pdfDoc = await PDFDocument.load(pdfBytes);
  return await pdfDoc.save({ useObjectStreams: true });
}

export async function getPDFInfo(pdfBytes) {
  const pdfDoc = await PDFDocument.load(pdfBytes);
  return {
    pageCount: pdfDoc.getPageCount(),
    title: pdfDoc.getTitle(),
    author: pdfDoc.getAuthor(),
  };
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
  URL.revokeObjectURL(url);
}
