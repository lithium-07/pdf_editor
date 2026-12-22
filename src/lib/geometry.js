// Coordinate helpers shared by the editor and the exporter.
//
// Annotations are stored in "view space": the page as the user sees it at 100%
// zoom, origin top-left, y pointing down, already rotated by the page's /Rotate.
// That is the same space pdf.js uses for a viewport at scale 1, so the editor
// can draw annotations by multiplying by the zoom, and the exporter can map them
// back into PDF user space with the functions below.

export function normalizeRotation(angle) {
  return (((Math.round(angle / 90) * 90) % 360) + 360) % 360;
}

// box: the page's visible box in PDF user space { x, y, width, height }.
export function viewSize(box, rotation) {
  const r = normalizeRotation(rotation);
  return r === 90 || r === 270
    ? { width: box.height, height: box.width }
    : { width: box.width, height: box.height };
}

// Map a view-space point to PDF user space.
export function viewToPdf(point, box, rotation) {
  const { x, y } = point;
  const { x: x0, y: y0, width: w, height: h } = box;
  switch (normalizeRotation(rotation)) {
    case 90:
      return { x: x0 + y, y: y0 + x };
    case 180:
      return { x: x0 + w - x, y: y0 + y };
    case 270:
      return { x: x0 + w - y, y: y0 + h - x };
    default:
      return { x: x0 + x, y: y0 + h - y };
  }
}

// Map a PDF user-space point to view space (the inverse of viewToPdf).
export function pdfToView(point, box, rotation) {
  const { x, y } = point;
  const { x: x0, y: y0, width: w, height: h } = box;
  switch (normalizeRotation(rotation)) {
    case 90:
      return { x: y - y0, y: x - x0 };
    case 180:
      return { x: x0 + w - x, y: y - y0 };
    case 270:
      return { x: y0 + h - y, y: x0 + w - x };
    default:
      return { x: x - x0, y: y0 + h - y };
  }
}

// The page box pdf.js renders: the crop box clipped to the media box.
export function visibleBox(page) {
  const crop = page.getCropBox();
  const media = page.getMediaBox();
  const x = Math.max(crop.x, media.x);
  const y = Math.max(crop.y, media.y);
  const right = Math.min(crop.x + crop.width, media.x + media.width);
  const top = Math.min(crop.y + crop.height, media.y + media.height);
  if (right <= x || top <= y) return media;
  return { x, y, width: right - x, height: top - y };
}

export function pageViewSize(page) {
  return viewSize(visibleBox(page), page.getRotation().angle);
}
