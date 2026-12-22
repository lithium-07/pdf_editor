// Inspects and normalizes fonts declared in a PDF so the editor can list a
// document's fonts, match the font/size/style of nearby PDF text, and embed
// matching TrueType fonts on export when available.
import { PDFDocument, PDFName, PDFDict, PDFArray, PDFNumber, PDFRawStream, decodePDFRawStream } from 'pdf-lib';

export const PDF_FONT_PREFIX = 'pdf:';
export const pdfFontId = family => `${PDF_FONT_PREFIX}${family}`;
export const isPdfFontId = id => typeof id === 'string' && id.startsWith(PDF_FONT_PREFIX);
export const pdfFontFamilyName = id => (isPdfFontId(id) ? id.slice(PDF_FONT_PREFIX.length) : '');

const SYMBOLIC_RE = /(?:^|[\s_-])(symbol(?:mt|ps)?|zapfdingbats|dingbats|wingdings\d*|webdings|marlett|mtextra|math|emoji)(?:$|[\s\d_-])/i;
const MONO_RE = /(mono|courier|consolas|menlo|monaco|inconsolata|fira\s*code|jetbrains|source\s*code|hack|iosevka|fixed)/i;
const SERIF_RE = /(serif|times|georgia|cambria|garamond|palatino|baskerville|minion|caslon|didot|bodoni|charter|merriweather|playfair|lora|pt\s*serif|crimson|book\s*antiqua|century)/i;
const SANS_RE = /(sans|arial|helvetica|calibri|verdana|tahoma|trebuchet|segoe|roboto|inter|lato|open\s*sans|montserrat|poppins|nunito|work\s*sans|dm\s*sans|plus\s*jakarta|ibm\s*plex\s*sans|sf\s*pro|avenir|futura|gill|optima|tahoma|ubuntu)/i;

const BOLD_RE = /(?:^|[-,\s_])(bold|black|heavy|semibold|semi\s*bold|demibold|demi\s*bold|demi|extrabold|extra\s*bold|ultrabold|ultra\s*bold|bd|b)(?:$|[-,\s_])|(?<!^)(Bold|Black|Heavy|SemiBold|DemiBold|ExtraBold|UltraBold)/;
const ITALIC_RE = /(?:^|[-,\s_])(italic|oblique|slanted|ital|it|obl)(?:$|[-,\s_])|(?<!^)(Italic|Oblique|Slanted)/;

// Well-known PostScript base names mapped to clean CSS/display family names.
const KNOWN_FAMILIES = new Map([
  ['times', 'Times New Roman'],
  ['timesroman', 'Times New Roman'],
  ['timesnewroman', 'Times New Roman'],
  ['timesnewromanps', 'Times New Roman'],
  ['timesnewromanpsmt', 'Times New Roman'],
  ['arial', 'Arial'],
  ['arialmt', 'Arial'],
  ['arialunicode', 'Arial Unicode MS'],
  ['arialunicodems', 'Arial Unicode MS'],
  ['helvetica', 'Helvetica'],
  ['helveticaneue', 'Helvetica Neue'],
  ['courier', 'Courier New'],
  ['couriernew', 'Courier New'],
  ['couriernewps', 'Courier New'],
  ['couriernewpsmt', 'Courier New'],
  ['calibri', 'Calibri'],
  ['cambria', 'Cambria'],
  ['georgia', 'Georgia'],
  ['verdana', 'Verdana'],
  ['tahoma', 'Tahoma'],
  ['trebuchet', 'Trebuchet MS'],
  ['trebuchetms', 'Trebuchet MS'],
  ['comicsans', 'Comic Sans MS'],
  ['comicsansms', 'Comic Sans MS'],
  ['palatino', 'Palatino'],
  ['palatinolinotype', 'Palatino Linotype'],
  ['garamond', 'Garamond'],
  ['consolas', 'Consolas'],
  ['segoeui', 'Segoe UI'],
  ['aptos', 'Aptos'],
  ['bookantiqua', 'Book Antiqua'],
  ['centurygothic', 'Century Gothic'],
  ['lucidasans', 'Lucida Sans'],
  ['lucidaconsole', 'Lucida Console'],
]);

export function inferFontFallback(name = '', hintFamily = '', flags = 0) {
  // PDF FontDescriptor Flags: bit 1 (1) = FixedPitch, bit 2 (2) = Serif.
  if (flags & 1) return 'mono';
  if (/mono/i.test(hintFamily)) return 'mono';
  if (MONO_RE.test(name)) return 'mono';
  if (flags & 2) return 'serif';
  if (/\bserif\b/i.test(hintFamily) && !/sans/i.test(hintFamily)) return 'serif';
  if (SANS_RE.test(name)) return 'sans';
  if (SERIF_RE.test(name)) return 'serif';
  return 'sans';
}

function cleanFamilyBase(raw) {
  let s = raw.replace(/^\/+/, '').trim();
  s = s.replace(/^[A-Z]{6}\+/, ''); // strip subset prefix (e.g. BCDEEE+)
  // Remove encoding/foundry suffixes like -WinAnsi, #20 escapes
  s = s.replace(/#([0-9A-Fa-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));

  // Split off explicit style segment after '-' or ',' first (e.g. "Calibri-BoldItalic", "Arial,Bold")
  let base = s;
  const sep = s.search(/[-,]/);
  if (sep > 0) {
    const head = s.slice(0, sep);
    const tail = s.slice(sep + 1);
    const styleOnly = /^(bold|italic|oblique|regular|roman|normal|medium|light|thin|black|heavy|book|demi|semi|extra|ultra|condensed|narrow|wide|mt|ps|std|pro|lt|it|bd|bi|obl|w\d+|\d+)+$/i;
    if (styleOnly.test(tail.replace(/[-,\s_]/g, ''))) {
      base = head;
    }
  }

  // Strip trailing foundry/style tokens glued onto the name (e.g. TimesNewRomanPSMT, ArialBoldMT)
  base = base
    .replace(/(?:PS)?MT$/i, '')
    .replace(/(?:BoldItalic|BoldOblique|SemiBold|DemiBold|ExtraBold|UltraBold|Regular|Oblique|Italic|Bold|Roman|Medium|Light|Thin|Black|Heavy)$/i, '')
    .replace(/[-_,\s]+$/g, '')
    .trim();

  if (!base) base = s.replace(/[-_,\s]+/g, ' ').trim();

  const compact = base.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (KNOWN_FAMILIES.has(compact)) return KNOWN_FAMILIES.get(compact);

  // Turn CamelCase / underscored PostScript names into readable CSS names ("SourceSansPro" -> "Source Sans Pro")
  return base
    .replace(/[_]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Parse a raw PDF font name (e.g. "/BCDEEE+Calibri-BoldItalic" or "Times-Roman")
 * into normalized family, fallback category, bold/italic flags, and symbolic status.
 */
export function parsePdfFontName(rawName = '', { hintFamily = '', flags = 0, fontWeight = 0, italicAngle = 0 } = {}) {
  const clean = String(rawName || '').replace(/^\/+/, '').trim();
  const isSubset = /^[A-Z]{6}\+/.test(clean);
  const withoutSubset = isSubset ? clean.slice(7) : clean;
  const symbolic = Boolean((flags & 4) || SYMBOLIC_RE.test(withoutSubset));
  const family = cleanFamilyBase(clean);
  const bold = Boolean(
    fontWeight >= 600
    || (flags & (1 << 18))
    || BOLD_RE.test(withoutSubset),
  );
  const italic = Boolean(
    (italicAngle && Math.abs(italicAngle) > 1)
    || (flags & 64)
    || ITALIC_RE.test(withoutSubset),
  );
  const fallback = inferFontFallback(family || withoutSubset, hintFamily, flags);
  return { family, fallback, bold, italic, symbolic, isSubset, rawName: clean };
}

function getFontDescriptor(context, fontDict) {
  const direct = fontDict.lookupMaybe(PDFName.of('FontDescriptor'), PDFDict);
  if (direct) return direct;
  const descendants = fontDict.lookupMaybe(PDFName.of('DescendantFonts'), PDFArray);
  if (!descendants || descendants.size() === 0) return null;
  const cidFont = context.lookupMaybe(descendants.get(0), PDFDict);
  return cidFont?.lookupMaybe(PDFName.of('FontDescriptor'), PDFDict) || null;
}

function numOf(dict, key) {
  const v = dict?.lookup(PDFName.of(key));
  return v instanceof PDFNumber ? v.asNumber() : 0;
}

// Walk every Font dict reachable from a PDFDocument's pages and Form XObjects.
function walkFontDicts(pdfDoc, visit) {
  const { context } = pdfDoc;
  const seenRes = new Set();
  const seenFont = new Set();

  const scanResources = res => {
    if (!(res instanceof PDFDict) || seenRes.has(res)) return;
    seenRes.add(res);

    const fonts = res.lookupMaybe(PDFName.of('Font'), PDFDict);
    if (fonts) {
      for (const [, ref] of fonts.entries()) {
        const fontDict = context.lookupMaybe(ref, PDFDict);
        if (!fontDict || seenFont.has(fontDict)) continue;
        seenFont.add(fontDict);
        visit(fontDict);
      }
    }

    const xobjects = res.lookupMaybe(PDFName.of('XObject'), PDFDict);
    if (xobjects) {
      for (const [, ref] of xobjects.entries()) {
        const xo = context.lookup(ref);
        const dict = xo?.dict;
        if (!(dict instanceof PDFDict)) continue;
        if (dict.get(PDFName.of('Subtype'))?.toString() !== '/Form') continue;
        scanResources(dict.lookupMaybe(PDFName.of('Resources'), PDFDict));
      }
    }
  };

  for (const page of pdfDoc.getPages()) {
    scanResources(page.node.Resources());
  }
}

/**
 * List the distinct text font families used in a PDF, in order of appearance.
 * @param {PDFDocument | Uint8Array} pdfOrBytes
 * @returns {Promise<Array<{ id: string, family: string, label: string, fallback: 'sans'|'serif'|'mono' }>>}
 */
export async function extractDocumentFonts(pdfOrBytes) {
  const pdfDoc = pdfOrBytes instanceof PDFDocument ? pdfOrBytes : await PDFDocument.load(pdfOrBytes);
  const byKey = new Map();

  walkFontDicts(pdfDoc, fontDict => {
    const base = fontDict.lookup(PDFName.of('BaseFont'));
    if (!base) return;
    const desc = getFontDescriptor(pdfDoc.context, fontDict);
    const meta = parsePdfFontName(base.toString(), {
      flags: numOf(desc, 'Flags'),
      fontWeight: numOf(desc, 'FontWeight'),
      italicAngle: numOf(desc, 'ItalicAngle'),
    });
    if (!meta.family || meta.symbolic) return;
    const key = meta.family.toLowerCase();
    if (!byKey.has(key)) {
      byKey.set(key, {
        id: pdfFontId(meta.family),
        family: meta.family,
        label: meta.family,
        fallback: meta.fallback,
      });
    }
  });

  return [...byKey.values()];
}

/**
 * Look for an embedded TrueType/OpenType font stream inside `pdfDoc` matching
 * `family` (and preferring matching bold/italic flags). Returns raw font bytes
 * suitable for `pdfDoc.embedFont(bytes)` with fontkit, or null if none is embedded.
 */
export function findEmbeddedFontBytes(pdfDoc, family, { bold = false, italic = false } = {}) {
  const target = String(family || '').trim().toLowerCase();
  if (!target) return null;

  let best = null;
  let bestScore = -1;

  walkFontDicts(pdfDoc, fontDict => {
    const base = fontDict.lookup(PDFName.of('BaseFont'));
    if (!base) return;
    const desc = getFontDescriptor(pdfDoc.context, fontDict);
    if (!desc) return;
    const stream = desc.lookup(PDFName.of('FontFile2')) || desc.lookup(PDFName.of('FontFile3'));
    if (!(stream instanceof PDFRawStream)) return;
    // Skip CFF-only FontFile3 streams that aren't OpenType (fontkit needs sfnt/OTF/TTF)
    if (stream === desc.lookup(PDFName.of('FontFile3'))) {
      const sub = stream.dict.get(PDFName.of('Subtype'))?.toString();
      if (sub !== '/OpenType') return;
    }

    const meta = parsePdfFontName(base.toString(), {
      flags: numOf(desc, 'Flags'),
      fontWeight: numOf(desc, 'FontWeight'),
      italicAngle: numOf(desc, 'ItalicAngle'),
    });
    if (meta.symbolic || meta.family.toLowerCase() !== target) return;

    // Score: prefer exact bold+italic match, and prefer unsubsetted fonts over subsets.
    const styleMatch = (meta.bold === bold ? 4 : 0) + (meta.italic === italic ? 4 : 0);
    const score = styleMatch + (meta.isSubset ? 0 : 2);
    if (score > bestScore) {
      bestScore = score;
      best = stream;
    }
  });

  if (!best) return null;
  try {
    return decodePDFRawStream(best).decode();
  } catch {
    return null;
  }
}
