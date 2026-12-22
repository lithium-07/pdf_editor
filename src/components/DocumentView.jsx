import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import PageView from './PageView';

const FALLBACK_SIZE = { width: 612, height: 792 };
const GAP = 16; // px between pages, matches gap-4
const PAD_TOP = 24; // matches py-6

/**
 * All pages in one scrolling column. Tracks which page is in view
 * (`onCurrentPageChange`), scrolls to a page when `scrollRequest` changes, and
 * keeps the view anchored on the same spot when the zoom changes.
 */
export default function DocumentView({
  scrollRef, pdfDoc, pages, sizes, zoom, currentPage, onCurrentPageChange, scrollRequest, renderOverlay, activePage, textPages, selectRequest, ...pageProps
}) {
  const pageEls = useRef([]);
  const observer = useRef(null);
  const [near, setNear] = useState(() => new Set([0, 1, 2]));
  const programmatic = useRef(false);
  const anchor = useRef(null); // { page, y (page units), xFrac }
  const current = useRef(currentPage);
  useLayoutEffect(() => { current.current = currentPage; }, [currentPage]);
  const onCurrent = useRef(onCurrentPageChange);
  useLayoutEffect(() => { onCurrent.current = onCurrentPageChange; }, [onCurrentPageChange]);
  const zoomRef = useRef(zoom);

  const sizeOf = i => sizes?.[i] || sizes?.[sizes.length - 1] || FALLBACK_SIZE;

  // ---- which pages are close enough to render ------------------------------
  useEffect(() => {
    const io = new IntersectionObserver(entries => {
      setNear(prev => {
        let next = prev;
        for (const e of entries) {
          const i = Number(e.target.dataset.slot);
          if (e.isIntersecting === prev.has(i)) continue;
          if (next === prev) next = new Set(prev);
          if (e.isIntersecting) next.add(i); else next.delete(i);
        }
        return next;
      });
    }, { root: scrollRef.current, rootMargin: '100% 0px' });
    observer.current = io;
    pageEls.current.forEach(el => el && io.observe(el));
    return () => { io.disconnect(); observer.current = null; };
  }, [scrollRef]);

  const slotRef = useCallback((i, el) => {
    const old = pageEls.current[i];
    if (old === el) return;
    if (old) observer.current?.unobserve(old);
    pageEls.current[i] = el;
    if (el) observer.current?.observe(el);
  }, []);

  // ---- current page and zoom anchor from the scroll position ----------------
  const measure = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const top = el.scrollTop;
    const bottom = top + el.clientHeight;
    const mid = top + el.clientHeight / 2;
    let best = 0;
    let bestVisible = -Infinity;
    const els = pageEls.current;
    for (let i = 0; i < els.length; i++) {
      const p = els[i];
      if (!p) continue;
      const a = p.offsetTop;
      const b = a + p.offsetHeight;
      const visible = Math.min(b, bottom) - Math.max(a, top);
      if (visible > bestVisible + 1) { bestVisible = visible; best = i; }
      if (mid >= a - GAP && mid < b) {
        anchor.current = { page: i, y: (mid - a) / zoomRef.current, xFrac: (el.scrollLeft + el.clientWidth / 2) / el.scrollWidth };
      }
    }
    return best;
  }, [scrollRef]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return undefined;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const best = measure();
        if (programmatic.current) { programmatic.current = false; return; }
        if (best != null && best !== current.current) onCurrent.current(best);
      });
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => { el.removeEventListener('scroll', onScroll); cancelAnimationFrame(raf); };
  }, [scrollRef, measure]);

  // Keep the point at the centre of the view in place when zooming.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    const prev = zoomRef.current;
    zoomRef.current = zoom;
    if (!el || prev === zoom) return;
    const a = anchor.current;
    const target = a && pageEls.current[a.page];
    if (!target) return;
    programmatic.current = true;
    el.scrollTop = target.offsetTop + a.y * zoom - el.clientHeight / 2;
    el.scrollLeft = a.xFrac * el.scrollWidth - el.clientWidth / 2;
  }, [zoom, scrollRef]);

  // ---- scroll to a page on request -------------------------------------------
  // A request waits until its page exists (after an insert, say), then runs once.
  const handled = useRef(null);
  useLayoutEffect(() => {
    const el = scrollRef.current;
    const req = scrollRequest;
    if (!req || handled.current === req) return;
    const target = pageEls.current[req.page];
    if (!el || !target) return;
    handled.current = req;
    let top = target.offsetTop - (req.y == null ? PAD_TOP / 2 : 0);
    if (req.y != null) top += req.y * zoomRef.current - el.clientHeight / 3;
    if (req.ifNeeded) {
      const pTop = target.offsetTop + (req.y ?? 0) * zoomRef.current;
      if (pTop >= el.scrollTop && pTop <= el.scrollTop + el.clientHeight - 40) return;
    }
    programmatic.current = true;
    el.scrollTop = Math.max(0, top);
    if (req.x != null) el.scrollLeft = Math.max(0, req.x * zoomRef.current + target.offsetLeft - el.clientWidth / 2);
    measure();
  }, [scrollRequest, scrollRef, measure, sizes, pdfDoc, pages.length]);

  return (
    <div ref={scrollRef} className="relative h-full overflow-auto bg-[#1a1a1a]" data-testid="document-view">
      {/* Auto margins, not flex centring: an over-wide page must overflow to the right so it can be scrolled. */}
      <div className="mx-auto flex w-fit flex-col items-center gap-4 px-8 py-6 pb-24">
        {pdfDoc && pages.map((annotations, i) => (
          <div key={i} ref={el => slotRef(i, el)} data-slot={i}>
            <PageView
              {...pageProps}
              pdfDoc={pdfDoc}
              index={i}
              size={sizeOf(i)}
              zoom={zoom}
              near={near.has(i)}
              annotations={annotations}
              active={activePage === i}
              textSource={textPages?.[i]}
              selectRequest={selectRequest?.page === i ? selectRequest : null}
            >
              {renderOverlay?.(i, sizeOf(i))}
            </PageView>
          </div>
        ))}
      </div>
    </div>
  );
}
