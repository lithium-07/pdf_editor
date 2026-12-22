import { describe, it, expect } from 'vitest';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { parsePdfFontName, extractDocumentFonts, pdfFontId } from './pdfFonts';

describe('parsePdfFontName', () => {
  it('parses subset prefixes, bold/italic variants, and PostScript aliases', () => {
    expect(parsePdfFontName('/BCDEEE+Calibri-BoldItalic')).toMatchObject({
      family: 'Calibri', fallback: 'sans', bold: true, italic: true, symbolic: false, isSubset: true,
    });
    expect(parsePdfFontName('ABCDEF+TimesNewRomanPS-BoldMT')).toMatchObject({
      family: 'Times New Roman', fallback: 'serif', bold: true, italic: false, symbolic: false, isSubset: true,
    });
    expect(parsePdfFontName('ABCDEF+ArialMT')).toMatchObject({
      family: 'Arial', fallback: 'sans', bold: false, italic: false, symbolic: false, isSubset: true,
    });
    expect(parsePdfFontName('Courier-Oblique')).toMatchObject({
      family: 'Courier New', fallback: 'mono', bold: false, italic: true, symbolic: false, isSubset: false,
    });
  });

  it('splits CamelCase custom font names and detects symbolic fonts', () => {
    expect(parsePdfFontName('ABCDEF+SourceSansPro-SemiBold')).toMatchObject({
      family: 'Source Sans Pro', fallback: 'sans', bold: true, italic: false, symbolic: false,
    });
    expect(parsePdfFontName('ABCDEF+FiraCode-Regular')).toMatchObject({
      family: 'Fira Code', fallback: 'mono', bold: false, italic: false, symbolic: false,
    });
    expect(parsePdfFontName('ABCDEF+SymbolMT').symbolic).toBe(true);
    expect(parsePdfFontName('ZapfDingbats').symbolic).toBe(true);
  });

  it('uses FontDescriptor flags and weights when provided', () => {
    const meta = parsePdfFontName('CustomXYZ', { flags: 2 | 64, fontWeight: 700 });
    expect(meta).toMatchObject({ family: 'Custom XYZ', fallback: 'serif', bold: true, italic: true });
  });
});

describe('extractDocumentFonts', () => {
  it('lists distinct non-symbolic font families from a PDF', async () => {
    const doc = await PDFDocument.create();
    const h = await doc.embedFont(StandardFonts.Helvetica);
    const hb = await doc.embedFont(StandardFonts.HelveticaBold);
    const t = await doc.embedFont(StandardFonts.TimesRomanItalic);
    const sym = await doc.embedFont(StandardFonts.Symbol);
    const p = doc.addPage([600, 800]);
    p.drawText('A', { x: 10, y: 700, size: 12, font: h });
    p.drawText('B', { x: 10, y: 680, size: 12, font: hb });
    p.drawText('C', { x: 10, y: 660, size: 12, font: t });
    p.drawText('•', { x: 10, y: 640, size: 12, font: sym });
    const bytes = await doc.save();

    const fonts = await extractDocumentFonts(bytes);
    expect(fonts).toEqual([
      { id: pdfFontId('Helvetica'), family: 'Helvetica', label: 'Helvetica', fallback: 'sans' },
      { id: pdfFontId('Times New Roman'), family: 'Times New Roman', label: 'Times New Roman', fallback: 'serif' },
    ]);
  });
});
