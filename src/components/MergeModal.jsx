import { useState } from 'react';
import { X, Upload, GripVertical, Trash2, FilePlus, FileText } from 'lucide-react';
import { mergePDFs, getPDFInfo } from '../utils/pdfUtils';

export default function MergeModal({ isOpen, onClose, onMergeComplete }) {
  const [files, setFiles] = useState([]);
  const [processing, setProcessing] = useState(false);
  const [dragIdx, setDragIdx] = useState(null);

  const handleSelect = async (e) => {
    for (const file of Array.from(e.target.files)) {
      if (file.type === 'application/pdf') {
        const buf = await file.arrayBuffer();
        const info = await getPDFInfo(buf);
        setFiles(f => [...f, { id: crypto.randomUUID(), name: file.name, size: file.size, bytes: new Uint8Array(buf), pages: info.pageCount }]);
      }
    }
    e.target.value = '';
  };

  const handleDrop = (e, dropIdx) => {
    e.preventDefault();
    if (dragIdx !== null && dragIdx !== dropIdx) {
      const arr = [...files];
      const [removed] = arr.splice(dragIdx, 1);
      arr.splice(dropIdx, 0, removed);
      setFiles(arr);
    }
    setDragIdx(null);
  };

  const handleMerge = async () => {
    if (files.length < 2) return;
    setProcessing(true);
    try {
      const merged = await mergePDFs(files.map(f => f.bytes));
      onMergeComplete(merged, 'merged.pdf');
      setFiles([]);
      onClose();
    } catch (err) {
      alert('Error merging');
    }
    setProcessing(false);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div className="bg-neutral-900 border border-neutral-800 rounded-xl w-full max-w-lg">
        <div className="flex items-center justify-between p-4 border-b border-neutral-800">
          <div className="flex items-center gap-2"><FilePlus size={18} /> <span className="font-semibold">Merge PDFs</span></div>
          <button onClick={onClose} className="p-1 hover:bg-neutral-800 rounded"><X size={18} /></button>
        </div>

        <div className="p-4">
          <label className="flex flex-col items-center justify-center h-24 border-2 border-dashed border-neutral-700 rounded cursor-pointer hover:border-neutral-500 mb-4">
            <Upload size={24} className="text-neutral-500 mb-1" />
            <span className="text-sm text-neutral-400">Add PDF files</span>
            <input type="file" accept=".pdf" multiple className="hidden" onChange={handleSelect} />
          </label>

          {files.length > 0 && (
            <div className="space-y-2 max-h-48 overflow-y-auto">
              {files.map((f, idx) => (
                <div key={f.id} draggable onDragStart={() => setDragIdx(idx)} onDragOver={e => e.preventDefault()} onDrop={e => handleDrop(e, idx)}
                  className={`flex items-center gap-2 p-2 bg-neutral-800 rounded ${dragIdx === idx ? 'opacity-50' : ''}`}>
                  <GripVertical size={14} className="cursor-grab text-neutral-500" />
                  <FileText size={16} className="text-neutral-400" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm truncate">{f.name}</p>
                    <p className="text-xs text-neutral-500">{f.pages} pages</p>
                  </div>
                  <button onClick={() => setFiles(files.filter(x => x.id !== f.id))} className="p-1 text-neutral-500 hover:text-red-400"><Trash2 size={14} /></button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 p-4 border-t border-neutral-800">
          <button onClick={onClose} className="px-3 py-2 text-sm hover:bg-neutral-800 rounded">Cancel</button>
          <button onClick={handleMerge} disabled={files.length < 2 || processing}
            className="px-4 py-2 bg-white text-black rounded font-medium text-sm disabled:opacity-50">
            {processing ? 'Merging...' : `Merge ${files.length} files`}
          </button>
        </div>
      </div>
    </div>
  );
}
