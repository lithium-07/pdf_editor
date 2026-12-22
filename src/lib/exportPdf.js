import { PDFDocument, StandardFonts, BlendMode, LineCapStyle, rgb, degrees } from 'pdf-lib';
import { visibleBox, viewToPdf, normalizeRotation } from './geometry';
import { baselineOffset, textLines } from './textLayout';
import { isPdfFontId, pdfFontFamilyName, inferFontFallback, findEmbeddedFontBytes } from './pdfFonts';
import { writeNote } from './notes';

const FONT_TABLE = {
  sans: [StandardFonts.Helvetica, StandardFonts.HelveticaBold, StandardFonts.HelveticaOblique, StandardFonts.HelveticaBoldOblique],
  serif: [StandardFonts.TimesRoman, StandardFonts.TimesRomanBold, StandardFonts.TimesRomanItalic, StandardFonts.TimesRomanBoldItalic],
  mono: [StandardFonts.Courier, StandardFonts.CourierBold, StandardFonts.CourierOblique, StandardFonts.CourierBoldOblique],
};

export function standardFontFor(ann) {
  const key = isPdfFontId(ann.fontFamily)
    ? (ann.fontFallback || inferFontFallback(pdfFontFamilyName(ann.fontFamily)))
    : ann.fontFamily;
  const row = FONT_TABLE[key] || FONT_TABLE.sans;
  return row[(ann.bold ? 1 : 0) + (ann.italic ? 2 : 0)];
}

export function parseColor(value, fallback = '#000000') {
  let hex = (typeof value === 'string' ? value : fallback).trim();
  if (!hex.startsWith('#')) hex = fallback;
  hex = hex.slice(1);
  if (hex.length === 3) hex = hex.split('').map(c => c + c).join('');
  const n = parseInt(hex.slice(0, 6), 16);
  if (Number.isNaN(n)) return parseColor(fallback);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

const r2 = n => Math.round(n * 100) / 100;

export function rectPath({ x, y, width, height }) {
  return `M ${r2(x)} ${r2(y)} H ${r2(x + width)} V ${r2(y + height)} H ${r2(x)} Z`;
}

export function ellipsePath({ x, y, width, height }) {
  const k = 0.5522847498;
  const rx = width / 2;
  const ry = height / 2;
  const cx = x + rx;
  const cy = y + ry;
  const ox = rx * k;
  const oy = ry * k;
  return [
    `M ${r2(cx - rx)} ${r2(cy)}`,
    `C ${r2(cx - rx)} ${r2(cy - oy)} ${r2(cx - ox)} ${r2(cy - ry)} ${r2(cx)} ${r2(cy - ry)}`,
    `C ${r2(cx + ox)} ${r2(cy - ry)} ${r2(cx + rx)} ${r2(cy - oy)} ${r2(cx + rx)} ${r2(cy)}`,
    `C ${r2(cx + rx)} ${r2(cy + oy)} ${r2(cx + ox)} ${r2(cy + ry)} ${r2(cx)} ${r2(cy + ry)}`,
    `C ${r2(cx - ox)} ${r2(cy + ry)} ${r2(cx - rx)} ${r2(cy + oy)} ${r2(cx - rx)} ${r2(cy)}`,
    'Z',
  ].join(' ');
}

export function polylinePath(points) {
  if (!points.length) return '';
  return points.map(([x, y], i) => `${i ? 'L' : 'M'} ${r2(x)} ${r2(y)}`).join(' ');
}

// Arrow = shaft plus two head strokes at the end point.
export function arrowPath(points, strokeWidth = 2) {
  const [[x1, y1], [x2, y2]] = points;
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const len = Math.max(10, strokeWidth * 4);
  const spread = Math.PI / 7;
  const a = [x2 - len * Math.cos(angle - spread), y2 - len * Math.sin(angle - spread)];
  const b = [x2 - len * Math.cos(angle + spread), y2 - len * Math.sin(angle + spread)];
  return `${polylinePath(points)} M ${r2(a[0])} ${r2(a[1])} L ${r2(x2)} ${r2(y2)} L ${r2(b[0])} ${r2(b[1])}`;
}

function dataUrlBytes(src) {
  const comma = src.indexOf(',');
  const meta = src.slice(0, comma);
  const body = src.slice(comma + 1);
  const bin = atob(body);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return { mime: meta.slice(5).split(';')[0], bytes: out };
}

function canEncode(font, text) {
  try {
    font.encodeText(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * Write annotations into the PDF and return the new bytes.
 *
 * @param {Uint8Array} bytes   the current document
 * @param {Array<Array>} pages one annotation list per page (see annotations.js)
 * @param {object} [opts]
 * @param {(ann) => Promise<{src: string, width: number, height: number}>} [opts.rasterizeText]
 *        renders a text annotation the standard PDF fonts cannot encode
 *        (emoji, CJK, ...) to a PNG. Without it such characters are dropped.
 */
export async function exportPdf(bytes, pages, opts = {}) {
  const doc = await PDFDocument.load(bytes);
  const pdfPages = doc.getPages();
  const fonts = new Map();
  const embeddedFonts = new Map();
  const images = new Map();
  let fontkitReady = false;

  const font = async name => {
    if (!fonts.has(name)) fonts.set(name, await doc.embedFont(name));
    return fonts.get(name);
  };
  const embeddedFontFor = async ann => {
    if (!isPdfFontId(ann.fontFamily)) return null;
    const family = pdfFontFamilyName(ann.fontFamily);
    const key = `${family.toLowerCase()}|${ann.bold ? 1 : 0}|${ann.italic ? 1 : 0}`;
    if (!embeddedFonts.has(key)) {
      const fontBytes = findEmbeddedFontBytes(doc, family, { bold: !!ann.bold, italic: !!ann.italic });
      if (!fontBytes) {
        embeddedFonts.set(key, null);
      } else {
        try {
          if (!fontkitReady) {
            const { default: fontkit } = await import('@pdf-lib/fontkit');
            doc.registerFontkit(fontkit);
            fontkitReady = true;
          }
          embeddedFonts.set(key, await doc.embedFont(fontBytes));
        } catch {
          embeddedFonts.set(key, null);
        }
      }
    }
    return embeddedFonts.get(key);
  };
  const image = async src => {
    if (!images.has(src)) {
      const { mime, bytes: data } = dataUrlBytes(src);
      images.set(src, mime === 'image/jpeg' || mime === 'image/jpg' ? await doc.embedJpg(data) : await doc.embedPng(data));
    }
    return images.get(src);
  };

  for (let i = 0; i < pdfPages.length; i++) {
    const anns = pages?.[i];
    if (!anns?.length) continue;
    const page = pdfPages[i];
    const box = visibleBox(page);
    const rotation = normalizeRotation(page.getRotation().angle);
    const rotate = degrees(rotation);
    const origin = viewToPdf({ x: 0, y: 0 }, box, rotation);
    const at = (x, y) => viewToPdf({ x, y }, box, rotation);
    const svg = (path, options) => page.drawSvgPath(path, { x: origin.x, y: origin.y, rotate, ...options });

    const drawImageAt = (img, x, y, width, height, opacity) => {
      const p = at(x, y + height);
      page.drawImage(img, { x: p.x, y: p.y, width, height, rotate, opacity });
    };

    for (const ann of anns) {
      switch (ann.type) {
        case 'highlight':
          svg(rectPath(ann), { color: parseColor(ann.color, '#ffeb3b'), opacity: ann.opacity ?? 0.4, blendMode: BlendMode.Multiply });
          break;
        case 'whiteout':
          svg(rectPath(ann), { color: parseColor(ann.fill, '#ffffff') });
          break;
        case 'note':
          writeNote(doc, page, ann);
          break;
        case 'redact':
          // Drawn black here; applyRedactions (redact.js) then removes what is under it.
          svg(rectPath(ann), { color: rgb(0, 0, 0) });
          break;
        case 'rect':
        case 'ellipse': {
          const path = ann.type === 'rect' ? rectPath(ann) : ellipsePath(ann);
          const opt = {};
          if (ann.fill) opt.color = parseColor(ann.fill);
          if (ann.stroke && ann.strokeWidth > 0) {
            opt.borderColor = parseColor(ann.stroke);
            opt.borderWidth = ann.strokeWidth;
          }
          if (opt.color || opt.borderColor) svg(path, opt);
          break;
        }
        case 'ink':
        case 'line':
        case 'arrow': {
          if (!ann.points?.length) break;
          const path = ann.type === 'arrow' ? arrowPath(ann.points, ann.strokeWidth) : polylinePath(ann.points);
          svg(path, {
            borderColor: parseColor(ann.stroke),
            borderWidth: ann.strokeWidth || 2,
            borderLineCap: LineCapStyle.Round,
            borderOpacity: ann.opacity ?? 1,
          });
          break;
        }
        case 'image':
          if (ann.src) drawImageAt(await image(ann.src), ann.x, ann.y, ann.width, ann.height, ann.opacity ?? 1);
          break;
        case 'text': {
          const text = String(ann.text ?? '');
          if (!text.trim()) break;
          const stripped = text.replace(/\r?\n|\r/g, '');
          const embedded = await embeddedFontFor(ann);
          let f = embedded && canEncode(embedded, stripped) ? embedded : null;
          if (!f) {
            f = await font(standardFontFor(ann));
            if (!canEncode(f, stripped)) {
              if (opts.rasterizeText) {
                const raster = await opts.rasterizeText(ann);
                drawImageAt(await image(raster.src), ann.x, ann.y, raster.width, raster.height, ann.opacity ?? 1);
                break;
              }
            }
          }
          const color = parseColor(ann.color);
          textLines(text).forEach((line, li) => {
            const safe = [...line].filter(ch => canEncode(f, ch)).join('');
            if (!safe) return;
            const p = at(ann.x, ann.y + baselineOffset(ann.fontSize, li));
            page.drawText(safe, { x: p.x, y: p.y, size: ann.fontSize, font: f, color, rotate, opacity: ann.opacity ?? 1 });
          });
          break;
        }
        default:
          break;
      }
    }
  }

  return doc.save();
}
