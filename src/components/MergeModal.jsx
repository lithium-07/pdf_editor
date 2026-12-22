import { useState } from 'react';
import { Upload, GripVertical, Trash2, FilePlus, FileText, Star } from 'lucide-react';
import { getPDFInfo } from '../utils/pdfUtils';
import { isPdfFile, isImageFile } from '../utils/fileTypes';
import { imageFileToPdf } from '../utils/imageFiles';
import { Modal, Button } from './ui';

// Combine the open document with other PDFs in any order. The open document
// keeps its edits; the result replaces it (and can be undone).
export default function MergeModal({ currentName, currentPages, onClose, onMerge, notify }) {
  const [items, setItems] = useState([{ id: 'current', current: true, name: currentName, pages: currentPages }]);
  const [dragIdx, setDragIdx] = useState(null);
  const [processing, setProcessing] = useState(false);

  const addFiles = async files => {
    for (const file of Array.from(files)) {
      if (!isPdfFile(file) && !isImageFile(file)) {
        notify(`${file.name} is not a PDF or an image`, 'error');
        continue;
      }
      try {
        // An image joins as a one-page PDF.
        const bytes = isPdfFile(file) ? new Uint8Array(await file.arrayBuffer()) : await imageFileToPdf(file);
        const info = await getPDFInfo(bytes);
        setItems(list => [...list, { id: `${file.name}-${Math.random()}`, name: file.name, bytes, pages: info.pageCount }]);
      } catch (err) {
        notify(`${file.name}: ${err.message}`, 'error');
      }
    }
  };

  const drop = (e, idx) => {
    e.preventDefault();
    if (dragIdx !== null && dragIdx !== idx) {
      const next = [...items];
      const [moved] = next.splice(dragIdx, 1);
      next.splice(idx, 0, moved);
      setItems(next);
    }
    setDragIdx(null);
  };

  const merge = async () => {
    setProcessing(true);
    try {
      await onMerge(items);
      onClose();
    } catch (err) {
      notify(err.message || 'Merging failed', 'error');
    }
    setProcessing(false);
  };

  const total = items.reduce((n, i) => n + i.pages, 0);

  return (
    <Modal title="Merge PDFs and images" icon={FilePlus} onClose={onClose}
      footer={<>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" onClick={merge} disabled={items.length < 2 || processing}>
          {processing ? 'Merging…' : `Merge into ${total} pages`}
        </Button>
      </>}>
      <div className="space-y-3 p-4">
        <label
          onDragOver={e => e.preventDefault()}
          onDrop={e => { if (e.dataTransfer.files.length) { e.preventDefault(); addFiles(e.dataTransfer.files); } }}
          className="flex h-24 cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-neutral-700 hover:border-neutral-500">
          <Upload size={22} className="mb-1 text-neutral-500" />
          <span className="text-sm text-neutral-400">Add PDFs or images (click or drop)</span>
          <input type="file" accept=".pdf,application/pdf,image/*" multiple className="hidden" onChange={e => { addFiles(e.target.files); e.target.value = ''; }} />
        </label>
        <p className="text-xs text-neutral-500">Drag to set the order.</p>
        <div className="space-y-1.5">
          {items.map((f, idx) => (
            <div key={f.id} draggable onDragStart={() => setDragIdx(idx)} onDragOver={e => e.preventDefault()} onDrop={e => drop(e, idx)}
              className={`flex items-center gap-2 rounded-md bg-neutral-800 p-2 ${dragIdx === idx ? 'opacity-50' : ''}`}>
              <GripVertical size={14} className="cursor-grab text-neutral-500" />
              {f.current ? <Star size={15} className="text-amber-400" /> : <FileText size={15} className="text-neutral-400" />}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm">{f.name}{f.current && <span className="text-neutral-500"> (open document)</span>}</p>
                <p className="text-xs text-neutral-500">{f.pages} page{f.pages === 1 ? '' : 's'}</p>
              </div>
              {!f.current && (
                <button title="Remove" onClick={() => setItems(items.filter(x => x.id !== f.id))} className="p-1 text-neutral-500 hover:text-red-400"><Trash2 size={14} /></button>
              )}
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}
