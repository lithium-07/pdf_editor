// The text of a page, as pdf.js extracts it, with enough geometry to find
// where any run of characters sits in view space. Used for search and for
// highlights that snap to text. Nothing here touches the DOM: the caller
// supplies `measure(text, style)` (relative glyph widths), so it runs in tests.

import { parsePdfFontName, pdfFontId } from './pdfFonts';

// a × b for pdf.js-style 6-number affine matrices.
export function multiply(a, b) {
  return [
    a[0] * b[0] + a[2] * b[1],
    a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3],
    a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4],
    a[1] * b[4] + a[3] * b[5] + a[5],
  ];
}

const uniform = text => text.length;

/**
 * @param {Array} items         textContent.items from pdf.js
 * @param {object} styles       textContent.styles
 * @param {number[]} transform  viewport.transform of the page at scale 1
 * @param {(text, style) => number} [measure]
 */
export function buildPageText(items, styles, transform, measure = uniform) {
  let text = '';
  const segments = [];
  for (const item of items) {
    if (typeof item.str !== 'string') continue; // marked-content markers
    if (item.str.length) {
      const tx = multiply(transform, item.transform);
      const style = styles?.[item.fontName] || {};
      const angle = Math.atan2(tx[1], tx[0]) + (style.vertical ? Math.PI / 2 : 0);
      const fontHeight = Math.hypot(tx[2], tx[3]);
      const length = (style.vertical ? item.height : item.width) || fontHeight * 0.5 * item.str.length;
      const ascentRatio = Number.isFinite(style.ascent) && style.ascent > 0 ? style.ascent : 0.8;
      const descentRatio = Number.isFinite(style.descent) ? Math.abs(style.descent) : 0.2;
      const fontMeta = parsePdfFontName(style.pdfFontName || '', { hintFamily: style.fontFamily || '' });
      segments.push({
        start: text.length,
        end: text.length + item.str.length,
        str: item.str,
        style: { ...style, fontName: item.fontName },
        fontSize: fontHeight,
        fontMeta,
        origin: [tx[4], tx[5]],
        dir: [Math.cos(angle), Math.sin(angle)],
        up: [Math.sin(angle), -Math.cos(angle)],
        ascent: fontHeight * ascentRatio,
        descent: fontHeight * descentRatio,
        length,
        offsets: null,
      });
      text += item.str;
    }
    if (item.hasEOL) text += '\n';
  }
  return { text, segments, measure };
}

// Fraction of the segment's length before each character (length + 1 values).
function offsetsOf(page, seg) {
  if (!seg.offsets) {
    const total = page.measure(seg.str, seg.style) || seg.str.length;
    const out = [0];
    for (let i = 1; i < seg.str.length; i++) out.push(page.measure(seg.str.slice(0, i), seg.style) / total);
    out.push(1);
    seg.offsets = out;
  }
  return seg.offsets;
}

// Axis-aligned view-space box around characters [from, to) of a segment.
function segmentBox(page, seg, from, to) {
  const off = offsetsOf(page, seg);
  const a = off[from] * seg.length;
  const b = off[to] * seg.length;
  const [ox, oy] = seg.origin;
  const [dx, dy] = seg.dir;
  const [ux, uy] = seg.up;
  const corners = [
    [a, seg.ascent], [b, seg.ascent], [a, -seg.descent], [b, -seg.descent],
  ].map(([t, u]) => [ox + dx * t + ux * u, oy + dy * t + uy * u]);
  const xs = corners.map(c => c[0]);
  const ys = corners.map(c => c[1]);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

// View-space boxes covering text[start, end), one per line.
export function rectsForRange(page, start, end) {
  const rects = [];
  for (const seg of page.segments) {
    if (seg.end <= start || seg.start >= end) continue;
    const from = Math.max(start, seg.start) - seg.start;
    const to = Math.min(end, seg.end) - seg.start;
    rects.push(segmentBox(page, seg, from, to));
  }
  return mergeLineRects(rects);
}

// Joins boxes that sit on the same line and touch, so a phrase split across
// several text items gives one box.
export function mergeLineRects(rects, tolerance = 2) {
  const out = [];
  for (const r of rects) {
    const prev = out[out.length - 1];
    const sameLine = prev && Math.abs(prev.y - r.y) < tolerance && Math.abs(prev.height - r.height) < tolerance * 2;
    const touching = prev && r.x <= prev.x + prev.width + Math.max(tolerance, r.height * 0.6) && r.x + r.width >= prev.x - tolerance;
    if (sameLine && touching) {
      const x = Math.min(prev.x, r.x);
      const y = Math.min(prev.y, r.y);
      prev.width = Math.max(prev.x + prev.width, r.x + r.width) - x;
      prev.height = Math.max(prev.y + prev.height, r.y + r.height) - y;
      prev.x = x;
      prev.y = y;
    } else {
      out.push({ ...r });
    }
  }
  return out;
}

const normalize = s => s.replace(/\s/g, ' ');

// All matches of `query` in the page text, as [{ start, end }].
export function findInText(text, query, { caseSensitive = false } = {}) {
  const q = normalize(query).replace(/ +/g, ' ').trim();
  if (!q) return [];
  let hay = normalize(text);
  let needle = q;
  if (!caseSensitive) {
    const lower = hay.toLowerCase();
    // Lower-casing can change the length of some characters; only use it
    // when offsets stay valid.
    if (lower.length === hay.length) { hay = lower; needle = q.toLowerCase(); }
  }
  const out = [];
  let i = hay.indexOf(needle);
  while (i !== -1) {
    out.push({ start: i, end: i + needle.length });
    i = hay.indexOf(needle, i + needle.length);
  }
  return out;
}

const overlap = (a0, a1, b0, b1) => Math.min(a1, b1) - Math.max(a0, b0);

// Boxes, one per line, around the characters a dragged box covers: a
// character counts when the box covers at least half of it along the line and
// any of it across.
export function rectsInBox(page, box) {
  const rects = [];
  for (const seg of page.segments) {
    if (!seg.str.trim()) continue;
    const whole = segmentBox(page, seg, 0, seg.str.length);
    if (overlap(whole.x, whole.x + whole.width, box.x, box.x + box.width) <= 0) continue;
    if (overlap(whole.y, whole.y + whole.height, box.y, box.y + box.height) <= 0) continue;
    const horizontal = Math.abs(seg.dir[0]) >= Math.abs(seg.dir[1]);
    let runStart = -1;
    const flush = end => {
      if (runStart >= 0) rects.push(segmentBox(page, seg, runStart, end));
      runStart = -1;
    };
    for (let i = 0; i < seg.str.length; i++) {
      const c = segmentBox(page, seg, i, i + 1);
      const along = horizontal
        ? overlap(c.x, c.x + c.width, box.x, box.x + box.width) / (c.width || 1)
        : overlap(c.y, c.y + c.height, box.y, box.y + box.height) / (c.height || 1);
      const across = horizontal
        ? overlap(c.y, c.y + c.height, box.y, box.y + box.height)
        : overlap(c.x, c.x + c.width, box.x, box.x + box.width);
      if (along >= 0.5 && across > 0) { if (runStart < 0) runStart = i; } else flush(i);
    }
    flush(seg.str.length);
  }
  return mergeLineRects(rects);
}

// A little room around text so highlights do not clip ascenders and descenders.
export function padRect(r, pad = 1) {
  return { x: r.x - pad, y: r.y - pad, width: r.width + pad * 2, height: r.height + pad * 2 };
}

/**
 * Sample the font family, size, and bold/italic style of the PDF text closest
 * to `point` in view space. Returns null when no text is nearby.
 */
export function textStyleAt(page, point, { maxDistance = 48 } = {}) {
  if (!page?.segments?.length || !point) return null;
  let best = null;
  let bestScore = Infinity;

  for (const seg of page.segments) {
    if (!seg.str.trim() || !(seg.fontSize > 0) || seg.fontMeta?.symbolic) continue;
    const box = segmentBox(page, seg, 0, seg.str.length);
    const dx = point.x < box.x ? box.x - point.x : point.x > box.x + box.width ? point.x - (box.x + box.width) : 0;
    const dy = point.y < box.y ? box.y - point.y : point.y > box.y + box.height ? point.y - (box.y + box.height) : 0;
    if (dy > maxDistance) continue;
    const maxDx = dy === 0 ? Math.max(maxDistance * 4, 200) : maxDistance;
    if (dx > maxDx) continue;
    // Prefer text on the same line (dy === 0) over text slightly above/below.
    const score = Math.hypot(dx, dy * 1.5);
    if (score < bestScore) {
      bestScore = score;
      best = seg;
    }
  }

  if (!best) return null;
  const meta = best.fontMeta;
  const fontSize = Math.min(96, Math.max(6, Math.round(best.fontSize * 2) / 2));
  const fontFamily = meta?.family ? pdfFontId(meta.family) : (meta?.fallback || 'sans');
  return {
    fontSize,
    fontFamily,
    fontFallback: meta?.fallback || 'sans',
    bold: Boolean(meta?.bold),
    italic: Boolean(meta?.italic),
  };
}
