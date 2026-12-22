import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { findInText, rectsForRange } from '../lib/textIndex';
import { loadPageText } from './useTextIndex';

/**
 * Searches the document's text. Returns the matches found so far (each with
 * its page and view-space boxes), whether the search is still running, and
 * the index of the current match.
 */
const NO_MATCHES = [];

export function useSearch(pdfDoc, { onFirstMatch } = {}) {
  const [query, setQuery] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [result, setResult] = useState({ key: null, matches: [], done: true });
  const [current, setCurrent] = useState(0);
  const q = query.trim();
  const key = pdfDoc && q ? `${q}\u0000${caseSensitive}` : null;
  const onFirst = useRef(onFirstMatch);
  useLayoutEffect(() => { onFirst.current = onFirstMatch; });

  useEffect(() => {
    if (!key) return undefined;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const matches = [];
      let announced = false;
      for (let i = 0; i < pdfDoc.numPages; i++) {
        const page = await loadPageText(pdfDoc, i);
        if (cancelled) return;
        if (page) {
          for (const m of findInText(page.text, q, { caseSensitive })) {
            matches.push({ page: i, start: m.start, end: m.end, rects: rectsForRange(page, m.start, m.end) });
          }
          if (!announced && matches.length) { announced = true; onFirst.current?.(matches[0]); }
        }
        if (i % 10 === 9 && i < pdfDoc.numPages - 1) setResult({ key, pdfDoc, matches: [...matches], done: false, scanned: i + 1 });
      }
      setResult({ key, pdfDoc, matches, done: true, scanned: pdfDoc.numPages });
      setCurrent(c => (c < matches.length ? c : 0));
    }, 180);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [key, pdfDoc, q, caseSensitive]);

  const live = key && result.key === key && result.pdfDoc === pdfDoc;
  const matches = live ? result.matches : NO_MATCHES;
  const done = key ? live && result.done : true;
  const byPage = useMemo(() => {
    const out = new Map();
    matches.forEach((m, i) => {
      if (!out.has(m.page)) out.set(m.page, []);
      out.get(m.page).push({ ...m, index: i });
    });
    return out;
  }, [matches]);

  return {
    query, setQuery: v => { setQuery(v); setCurrent(0); },
    caseSensitive, setCaseSensitive,
    matches, byPage, done, scanned: live ? result.scanned : 0,
    current: Math.min(current, Math.max(0, matches.length - 1)), setCurrent,
  };
}
