// The annotation model. Everything the user adds to a page lives here, in view
// space at 100% zoom (see geometry.js), so it survives zooming, page operations,
// saving and export. `pages` is an array with one annotation list per page.
//
// Shapes:
//   text      { x, y, width, height, text, fontSize, color, fontFamily, bold, italic }
//   highlight { x, y, width, height, color, opacity }
//   rect      { x, y, width, height, stroke, strokeWidth, fill }   (fill may be null)
//   ellipse   { x, y, width, height, stroke, strokeWidth, fill }
//   whiteout  { x, y, width, height, fill }
//   redact    { x, y, width, height }   (content under it is removed on export, see redact.js)
//   ink       { points: [[x, y], ...], stroke, strokeWidth, opacity }
//   line      { points: [[x1, y1], [x2, y2]], stroke, strokeWidth }
//   arrow     { points: [[x1, y1], [x2, y2]], stroke, strokeWidth }
//   image     { x, y, width, height, src }   (src is a PNG or JPEG data URL)
//   note      { x, y, width, height, text, color, author, date }   (a sticky-note comment, see notes.js)

let counter = 0;
export function newId() {
  counter += 1;
  return `a${Date.now().toString(36)}${counter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export const BOX_TYPES = ['highlight', 'rect', 'ellipse', 'whiteout', 'redact'];
export const POINT_TYPES = ['ink', 'line', 'arrow'];
export const UPRIGHT_TYPES = ['text', 'image', 'note'];

export function emptyPages(count) {
  return Array.from({ length: count }, () => []);
}

export function bounds(ann) {
  if (POINT_TYPES.includes(ann.type)) {
    const xs = ann.points.map(p => p[0]);
    const ys = ann.points.map(p => p[1]);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
  }
  return { x: ann.x, y: ann.y, width: ann.width || 0, height: ann.height || 0 };
}

// Apply a point mapping to an annotation. Boxes are re-fitted around their
// mapped corners; text and images keep their size and stay upright, only their
// centre moves.
export function mapAnnotation(ann, map) {
  if (POINT_TYPES.includes(ann.type)) {
    return { ...ann, points: ann.points.map(([x, y]) => { const p = map(x, y); return [p.x, p.y]; }) };
  }
  if (UPRIGHT_TYPES.includes(ann.type)) {
    const c = map(ann.x + ann.width / 2, ann.y + ann.height / 2);
    return { ...ann, x: c.x - ann.width / 2, y: c.y - ann.height / 2 };
  }
  const a = map(ann.x, ann.y);
  const b = map(ann.x + ann.width, ann.y + ann.height);
  return {
    ...ann,
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(b.x - a.x),
    height: Math.abs(b.y - a.y),
  };
}

// Rotate a page's annotations along with the page. `size` is the page's view
// size before rotating; `delta` is +90 (clockwise) or -90.
export function rotateAnnotations(anns, size, delta) {
  const { width: w, height: h } = size;
  const steps = ((Math.round(delta / 90) % 4) + 4) % 4;
  let out = anns;
  let cw = w;
  let ch = h;
  for (let i = 0; i < steps; i++) {
    const height = ch;
    out = out.map(a => mapAnnotation(a, (x, y) => ({ x: height - y, y: x })));
    [cw, ch] = [ch, cw];
  }
  return out;
}

export function cloneAnnotation(ann, dx = 0, dy = 0) {
  return mapAnnotation({ ...ann, id: newId() }, (x, y) => ({ x: x + dx, y: y + dy }));
}

// Page-level operations, mirroring the ones applied to the PDF bytes.
export function deletePageAnnotations(pages, indices) {
  const drop = new Set(indices);
  return pages.filter((_, i) => !drop.has(i));
}

// `order` lists source page indices; an index may repeat (duplicated pages).
export function reorderPageAnnotations(pages, order) {
  const seen = new Set();
  return order.map(i => {
    const list = pages[i] || [];
    if (!seen.has(i)) { seen.add(i); return list; }
    return list.map(a => ({ ...a, id: newId() }));
  });
}

export function duplicatePageAnnotations(pages, index) {
  const copy = pages[index].map(a => ({ ...a, id: newId() }));
  return [...pages.slice(0, index + 1), copy, ...pages.slice(index + 1)];
}

export function insertBlankPageAnnotations(pages, index) {
  return [...pages.slice(0, index), [], ...pages.slice(index)];
}

export function hasAnnotations(pages) {
  return pages.some(p => p.length > 0);
}
