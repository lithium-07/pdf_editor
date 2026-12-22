import { useEffect, useRef, useState } from 'react';
import { RotateCw, Trash2, Copy, FilePlus2 } from 'lucide-react';
import { renderPageToCanvas } from '../utils/pdfUtils';
import AnnotationSvg from './AnnotationSvg';

const THUMB_WIDTH = 132;

function Thumbnail({ pdfDoc, index, annotations }) {
  const boxRef = useRef(null);
  const canvasRef = useRef(null);
  const [size, setSize] = useState(null);
  const [seen, setSeen] = useState(false);

  // Render only once the thumbnail has scrolled near the visible part of the list.
  useEffect(() => {
    const el = boxRef.current;
    if (!el || seen) return undefined;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) setSeen(true); }, { rootMargin: '400px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [seen]);

  useEffect(() => {
    if (!seen || !pdfDoc || index >= pdfDoc.numPages) return undefined;
    let cancelled = false;
    pdfDoc.getPage(index + 1).then(page => {
      if (cancelled || !canvasRef.current) return null;
      const vp = page.getViewport({ scale: 1 });
      setSize({ width: vp.width, height: vp.height });
      return renderPageToCanvas(pdfDoc, index + 1, canvasRef.current, THUMB_WIDTH / vp.width);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [seen, pdfDoc, index]);

  const h = size ? (THUMB_WIDTH * size.height) / size.width : THUMB_WIDTH * 1.3;
  return (
    <div ref={boxRef} className="relative bg-white" style={{ width: THUMB_WIDTH, height: h }}>
      <canvas ref={canvasRef} className="absolute inset-0" />
      {size && <AnnotationSvg annotations={annotations} width={size.width} height={size.height} />}
    </div>
  );
}

export default function PageThumbnails({
  pdfDoc, pages, currentPage, setCurrentPage, onRotatePage, onDeletePage, onDuplicatePage, onInsertPage, onMovePage,
}) {
  const [dragIdx, setDragIdx] = useState(null);
  const [overIdx, setOverIdx] = useState(null);
  const listRef = useRef(null);

  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${currentPage}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [currentPage]);

  const drop = (e, idx) => {
    e.preventDefault();
    if (dragIdx !== null && dragIdx !== idx) onMovePage(dragIdx, idx);
    setDragIdx(null);
    setOverIdx(null);
  };

  return (
    <div ref={listRef} className="w-44 shrink-0 space-y-3 overflow-y-auto border-r border-neutral-800 bg-neutral-950 p-3" aria-label="Pages">
      {pages.map((anns, idx) => (
        <div
          key={idx}
          data-index={idx}
          draggable
          onDragStart={e => { setDragIdx(idx); e.dataTransfer.effectAllowed = 'move'; }}
          onDragOver={e => { e.preventDefault(); setOverIdx(idx); }}
          onDragLeave={() => setOverIdx(o => (o === idx ? null : o))}
          onDrop={e => drop(e, idx)}
          onDragEnd={() => { setDragIdx(null); setOverIdx(null); }}
          onClick={() => setCurrentPage(idx)}
          className={`group relative mx-auto w-fit cursor-pointer rounded transition-all
            ${currentPage === idx ? 'ring-2 ring-blue-500' : 'ring-1 ring-neutral-800 hover:ring-neutral-600'}
            ${overIdx === idx && dragIdx !== idx ? 'ring-2 ring-blue-300' : ''}
            ${dragIdx === idx ? 'opacity-40' : ''}`}
        >
          <Thumbnail pdfDoc={pdfDoc} index={idx} annotations={anns} />
          <div className="mt-1 pb-0.5 text-center text-xs text-neutral-400">{idx + 1}</div>
          <div className="absolute right-1 top-1 flex flex-col gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
            {[
              { icon: RotateCw, label: 'Rotate', fn: () => onRotatePage(idx, 90) },
              { icon: Copy, label: 'Duplicate', fn: () => onDuplicatePage(idx) },
              { icon: FilePlus2, label: 'Insert blank page after', fn: () => onInsertPage(idx) },
              ...(pages.length > 1 ? [{ icon: Trash2, label: 'Delete', fn: () => onDeletePage(idx), danger: true }] : []),
            ].map(b => (
              <button key={b.label} title={b.label} aria-label={`${b.label} page ${idx + 1}`}
                onClick={e => { e.stopPropagation(); b.fn(); }}
                className={`rounded p-1 text-white shadow ${b.danger ? 'bg-red-600/90 hover:bg-red-600' : 'bg-neutral-900/85 hover:bg-neutral-700'}`}>
                <b.icon size={12} />
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
