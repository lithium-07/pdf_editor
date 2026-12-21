import { FONT_FAMILIES, baselineOffset, textLines, LINE_HEIGHT, FONT_SIZE_MULT } from './textLayout';

// Render a text annotation to a PNG with the browser's fonts. Used on export
// for text the standard PDF fonts cannot encode (emoji, CJK, Cyrillic, ...).
export async function rasterizeText(ann) {
  const scale = 4;
  const lines = textLines(ann.text);
  const font = `${ann.italic ? 'italic ' : ''}${ann.bold ? 'bold ' : ''}${ann.fontSize * scale}px ${(FONT_FAMILIES[ann.fontFamily] || FONT_FAMILIES.sans).css}`;
  const measure = document.createElement('canvas').getContext('2d');
  measure.font = font;
  const width = Math.max(1, ...lines.map(l => measure.measureText(l).width)) / scale;
  const height = ann.fontSize * FONT_SIZE_MULT * ((lines.length - 1) * LINE_HEIGHT + 1);
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(width * scale) + 2;
  canvas.height = Math.ceil(height * scale) + 2;
  const ctx = canvas.getContext('2d');
  ctx.font = font;
  ctx.fillStyle = ann.color || '#000000';
  ctx.textBaseline = 'alphabetic';
  lines.forEach((line, i) => ctx.fillText(line, 0, baselineOffset(ann.fontSize, i) * scale));
  return { src: canvas.toDataURL('image/png'), width: canvas.width / scale, height: canvas.height / scale };
}
