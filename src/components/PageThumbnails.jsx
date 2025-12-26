import { useEffect, useState } from 'react';
import { loadPDFForRendering, renderPageToCanvas } from '../utils/pdfUtils';
import { GripVertical, RotateCw, Trash2, Copy } from 'lucide-react';

export default function PageThumbnails({
  pdfBytes, currentPage, setCurrentPage, totalPages,
  onRotatePage, onDeletePage, onDuplicatePage, onReorderPages
}) {
  const [thumbnails, setThumbnails] = useState([]);
  const [draggedIdx, setDraggedIdx] = useState(null);
  const [dragOverIdx, setDragOverIdx] = useState(null);

  useEffect(() => {
    if (!pdfBytes) { setThumbnails([]); return; }
    const gen = async () => {
      const doc = await loadPDFForRendering(pdfBytes);
      const thumbs = [];
      for (let i = 1; i <= doc.numPages; i++) {
        const canvas = document.createElement('canvas');
        await renderPageToCanvas(doc, i, canvas, 0.15);
        thumbs.push({ pageNum: i, dataUrl: canvas.toDataURL() });
      }
      setThumbnails(thumbs);
    };
    gen();
  }, [pdfBytes, totalPages]);

  const handleDrop = (e, dropIdx) => {
    e.preventDefault();
    if (draggedIdx !== null && draggedIdx !== dropIdx) {
      const order = Array.from({ length: totalPages }, (_, i) => i);
      const [removed] = order.splice(draggedIdx, 1);
      order.splice(dropIdx, 0, removed);
      onReorderPages(order);
    }
    setDraggedIdx(null);
    setDragOverIdx(null);
  };

  if (!thumbnails.length) return <div className="w-40 bg-neutral-950 border-r border-neutral-800" />;

  return (
    <div className="w-40 bg-neutral-950 border-r border-neutral-800 overflow-y-auto p-2 space-y-2">
      {thumbnails.map((t, idx) => (
        <div
          key={t.pageNum}
          draggable
          onDragStart={() => setDraggedIdx(idx)}
          onDragOver={(e) => { e.preventDefault(); setDragOverIdx(idx); }}
          onDragLeave={() => setDragOverIdx(null)}
          onDrop={(e) => handleDrop(e, idx)}
          onDragEnd={() => { setDraggedIdx(null); setDragOverIdx(null); }}
          onClick={() => setCurrentPage(t.pageNum)}
          className={`group relative rounded overflow-hidden cursor-pointer transition-all
            ${currentPage === t.pageNum ? 'ring-2 ring-white' : 'ring-1 ring-neutral-700 hover:ring-neutral-600'}
            ${dragOverIdx === idx ? 'ring-2 ring-blue-500 scale-105' : ''}
            ${draggedIdx === idx ? 'opacity-50' : ''}`}
        >
          <img src={t.dataUrl} alt={`Page ${t.pageNum}`} className="w-full bg-white" draggable={false} />
          <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/80 px-2 py-1">
            <span className="text-xs">{t.pageNum}</span>
          </div>
          <div className="absolute top-1 left-1 opacity-0 group-hover:opacity-100">
            <GripVertical size={12} className="text-white drop-shadow cursor-grab" />
          </div>
          <div className="absolute top-1 right-1 flex gap-0.5 opacity-0 group-hover:opacity-100">
            <button onClick={(e) => { e.stopPropagation(); onRotatePage(idx); }} className="p-1 bg-black/60 rounded">
              <RotateCw size={10} />
            </button>
            <button onClick={(e) => { e.stopPropagation(); onDuplicatePage(idx); }} className="p-1 bg-black/60 rounded">
              <Copy size={10} />
            </button>
            {totalPages > 1 && (
              <button onClick={(e) => { e.stopPropagation(); onDeletePage(idx); }} className="p-1 bg-red-600/80 rounded">
                <Trash2 size={10} />
              </button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
