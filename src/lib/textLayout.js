import { isPdfFontId, pdfFontFamilyName, inferFontFallback } from './pdfFonts';

// Text layout constants shared by the on-screen editor (Fabric) and the PDF
// exporter, so exported text lands where it was drawn.
//
// Fabric places the baseline of line i at
//   top + H * (i * lineHeight + (1 - FONT_SIZE_FRACTION)),  H = fontSize * FONT_SIZE_MULT
export const LINE_HEIGHT = 1.16;
export const FONT_SIZE_MULT = 1.13;
export const FONT_SIZE_FRACTION = 0.222;

export const FONT_FAMILIES = {
  sans: { label: 'Sans', css: 'Helvetica, Arial, sans-serif' },
  serif: { label: 'Serif', css: '"Times New Roman", Times, serif' },
  mono: { label: 'Mono', css: '"Courier New", Courier, monospace' },
};

export function fontCss(fontFamily, fontFallback) {
  if (FONT_FAMILIES[fontFamily]) return FONT_FAMILIES[fontFamily].css;
  if (isPdfFontId(fontFamily)) {
    const name = pdfFontFamilyName(fontFamily).replace(/"/g, '\\"');
    const fb = FONT_FAMILIES[fontFallback || inferFontFallback(name)] || FONT_FAMILIES.sans;
    return `"${name}", ${fb.css}`;
  }
  return FONT_FAMILIES.sans.css;
}

export function baselineOffset(fontSize, lineIndex) {
  const h = fontSize * FONT_SIZE_MULT;
  return h * (lineIndex * LINE_HEIGHT + (1 - FONT_SIZE_FRACTION));
}

export function textLines(text) {
  return String(text ?? '').split(/\r\n|\r|\n/);
}
