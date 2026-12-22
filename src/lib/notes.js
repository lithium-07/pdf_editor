// Sticky-note comments. In the editor a note is an annotation of type `note`
// ({ x, y, width, height, text, color, author, date }); in the PDF it is a
// standard Text annotation, so Acrobat, Preview and browsers show it as a
// comment. Notes already in a PDF are read back into the editor.
import {
  PDFName, PDFHexString, PDFString, PDFRef, PDFArray, PDFDict, PDFNumber,
  pushGraphicsState, popGraphicsState, setFillingRgbColor, setStrokingRgbColor, setLineWidth,
  moveTo, lineTo, closePath, fillAndStroke, stroke,
} from 'pdf-lib';
import { viewToPdf, pdfToView, visibleBox, normalizeRotation } from './geometry';

export const NOTE_SIZE = 22;
export const NOTE_COLORS = ['#facc15', '#fb923c', '#f472b6', '#60a5fa', '#4ade80'];

function hexToRgb(hex) {
  const n = parseInt((hex || '#facc15').slice(1, 7), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function rgbToHex(values) {
  const [r, g, b] = values.map(v => Math.round(Math.max(0, Math.min(1, v)) * 255));
  return `#${[r, g, b].map(v => v.toString(16).padStart(2, '0')).join('')}`;
}

// The note icon: a coloured sheet with a folded corner and three lines.
export function noteIconSrc(color) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="44" height="44" viewBox="0 0 22 22">
<path d="M2 2h18v12l-6 6H2z" fill="${color}" stroke="rgba(0,0,0,0.45)" stroke-width="1"/>
<path d="M14 20v-6h6" fill="rgba(0,0,0,0.18)" stroke="rgba(0,0,0,0.45)" stroke-width="1"/>
<path d="M5 7h12M5 10.5h12M5 14h7" stroke="rgba(0,0,0,0.55)" stroke-width="1.2" stroke-linecap="round"/>
</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

// Same icon as PDF drawing operators, in a 22×22 box with y up.
function iconOperators(color) {
  const [r, g, b] = hexToRgb(color);
  return [
    pushGraphicsState(),
    setFillingRgbColor(r, g, b),
    setStrokingRgbColor(r * 0.55, g * 0.55, b * 0.55),
    setLineWidth(1),
    moveTo(2, 20), lineTo(20, 20), lineTo(20, 8), lineTo(14, 2), lineTo(2, 2), closePath(), fillAndStroke(),
    setFillingRgbColor(r * 0.82, g * 0.82, b * 0.82),
    moveTo(14, 2), lineTo(14, 8), lineTo(20, 8), closePath(), fillAndStroke(),
    setStrokingRgbColor(r * 0.45, g * 0.45, b * 0.45),
    setLineWidth(1.2),
    moveTo(5, 15), lineTo(17, 15), moveTo(5, 11.5), lineTo(17, 11.5), moveTo(5, 8), lineTo(12, 8), stroke(),
    popGraphicsState(),
  ];
}

// Write one note into a pdf-lib page as a Text annotation.
export function writeNote(doc, page, ann) {
  const box = visibleBox(page);
  const rotation = normalizeRotation(page.getRotation().angle);
  const a = viewToPdf({ x: ann.x, y: ann.y }, box, rotation);
  const b = viewToPdf({ x: ann.x + NOTE_SIZE, y: ann.y + NOTE_SIZE }, box, rotation);
  const rect = [Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(a.x, b.x), Math.max(a.y, b.y)];
  const { context } = doc;
  const appearance = context.register(context.formXObject(iconOperators(ann.color), {
    BBox: [0, 0, NOTE_SIZE, NOTE_SIZE],
    Resources: {},
  }));
  const dict = context.obj({
    Type: 'Annot',
    Subtype: 'Text',
    Rect: rect,
    Name: 'Comment',
    Open: false,
    F: 4 | 8 | 16, // print, no zoom, no rotate: the icon stays upright and the same size
    C: hexToRgb(ann.color),
    AP: { N: appearance },
  });
  dict.set(PDFName.of('Contents'), PDFHexString.fromText(String(ann.text ?? '')));
  if (ann.author) dict.set(PDFName.of('T'), PDFHexString.fromText(ann.author));
  dict.set(PDFName.of('NM'), PDFHexString.fromText(String(ann.id)));
  dict.set(PDFName.of('M'), PDFString.fromDate(new Date(ann.date || Date.now())));
  page.node.addAnnot(context.register(dict));
}

const textOf = obj => {
  if (obj instanceof PDFHexString || obj instanceof PDFString) return obj.decodeText();
  return '';
};

/**
 * Take the Text annotations (sticky notes) out of a loaded pdf-lib document
 * and return them as note annotations, one list per page. Their popups go too.
 * Returns null when the document has none (the document is unchanged).
 */
export function takeNotes(doc, makeId) {
  const pages = doc.getPages();
  const found = pages.map(() => []);
  let any = false;
  pages.forEach((page, i) => {
    const annots = page.node.Annots();
    if (!annots) return;
    const box = visibleBox(page);
    const rotation = page.getRotation().angle;
    const remove = new Set();
    for (const ref of annots.asArray()) {
      const dict = doc.context.lookup(ref);
      if (!(dict instanceof PDFDict)) continue;
      if (dict.get(PDFName.of('Subtype'))?.toString() !== '/Text') continue;
      // A reply is part of another note's thread; fold it into the text below.
      if (dict.get(PDFName.of('IRT'))) { remove.add(ref); continue; }
      const rect = dict.lookup(PDFName.of('Rect'));
      if (!(rect instanceof PDFArray) || rect.size() < 4) continue;
      const [x1, y1, x2, y2] = rect.asArray().map(n => (n instanceof PDFNumber ? n.asNumber() : 0));
      const p = pdfToView({ x: Math.min(x1, x2), y: Math.max(y1, y2) }, box, rotation);
      const q = pdfToView({ x: Math.max(x1, x2), y: Math.min(y1, y2) }, box, rotation);
      const color = dict.lookup(PDFName.of('C'));
      const rgb = color instanceof PDFArray && color.size() === 3 ? color.asArray().map(n => n.asNumber()) : null;
      found[i].push({
        id: makeId(),
        type: 'note',
        x: Math.min(p.x, q.x),
        y: Math.min(p.y, q.y),
        width: NOTE_SIZE,
        height: NOTE_SIZE,
        text: textOf(dict.lookup(PDFName.of('Contents'))),
        author: textOf(dict.lookup(PDFName.of('T'))),
        color: rgb ? rgbToHex(rgb) : NOTE_COLORS[0],
        date: Date.now(),
        ref,
      });
      remove.add(ref);
      const popup = dict.get(PDFName.of('Popup'));
      if (popup instanceof PDFRef) remove.add(popup);
    }
    // Replies: append their text to the note they answer.
    for (const ref of annots.asArray()) {
      const dict = doc.context.lookup(ref);
      const irt = dict instanceof PDFDict ? dict.get(PDFName.of('IRT')) : null;
      if (!irt) continue;
      const parent = found[i].find(n => n.ref === irt);
      const body = textOf(dict.lookup(PDFName.of('Contents')));
      if (parent && body) {
        const who = textOf(dict.lookup(PDFName.of('T')));
        parent.text = `${parent.text}\n\n${who ? `${who}: ` : ''}${body}`.trim();
      }
      const popup = dict.get(PDFName.of('Popup'));
      if (popup instanceof PDFRef) remove.add(popup);
    }
    // Popups that point back at a removed note.
    for (const ref of annots.asArray()) {
      const dict = doc.context.lookup(ref);
      if (!(dict instanceof PDFDict) || dict.get(PDFName.of('Subtype'))?.toString() !== '/Popup') continue;
      const parent = dict.get(PDFName.of('Parent'));
      if (parent instanceof PDFRef && remove.has(parent)) remove.add(ref);
    }
    if (!remove.size) return;
    any = true;
    for (const ref of remove) page.node.removeAnnot(ref);
    found[i].forEach(n => { delete n.ref; });
  });
  return any ? found : null;
}
