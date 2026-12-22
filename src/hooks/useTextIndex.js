import { useCallback, useState } from 'react';
import { buildPageText } from '../lib/textIndex';

// Relative glyph widths for positioning characters inside a text item. pdf.js
// registers each embedded font under the item's font name once the page has
// been drawn; before that the generic family is a close enough stand-in.
let ctx = null;
function measureGlyphs(text, style) {
  ctx ??= document.createElement('canvas').getContext('2d');
  ctx.font = `100px "${style.fontName}", ${style.fontFamily || 'sans-serif'}`;
  return ctx.measureText(text).width;
}

const loads = new WeakMap(); // pdf.js document -> Map(page index -> Promise)

// The text of one page, loaded once per pdf.js document.
export function loadPageText(pdfDoc, index) {
  let perDoc = loads.get(pdfDoc);
  if (!perDoc) { perDoc = new Map(); loads.set(pdfDoc, perDoc); }
  if (!perDoc.has(index)) {
    perDoc.set(index, pdfDoc.getPage(index + 1).then(async page => {
      const tc = await page.getTextContent();
      const fontNames = Object.keys(tc.styles || {});
      if (fontNames.some(fn => !page.commonObjs.has(fn))) {
        await page.getOperatorList().catch(() => {});
      }
      const styles = {};
      for (const fn of fontNames) {
        const obj = page.commonObjs.has(fn) ? page.commonObjs.get(fn) : null;
        styles[fn] = { ...tc.styles[fn], pdfFontName: obj?.name || '' };
      }
      return buildPageText(tc.items, styles, page.getViewport({ scale: 1 }).transform, measureGlyphs);
    }).catch(() => null));
  }
  return perDoc.get(index);
}

const NONE = {};

// Page texts as React state, for pages that asked for theirs with `ensure`.
export function useTextIndex(pdfDoc) {
  const [store, setStore] = useState({ doc: null, pages: NONE });
  const pages = store.doc === pdfDoc ? store.pages : NONE;
  const ensure = useCallback(index => {
    if (!pdfDoc || index >= pdfDoc.numPages) return;
    loadPageText(pdfDoc, index).then(text => {
      if (!text) return;
      setStore(s => {
        const base = s.doc === pdfDoc ? s.pages : NONE;
        return base[index] === text ? s : { doc: pdfDoc, pages: { ...base, [index]: text } };
      });
    });
  }, [pdfDoc]);
  return { pages, ensure };
}
