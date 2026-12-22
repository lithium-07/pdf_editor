import { useState } from 'react';
import { Upload, FileText, Clock, Trash2, AlertCircle, Loader2, PenTool, Layers, Lock } from 'lucide-react';
import { isPdfFile, isImageFile } from '../utils/fileTypes';
import GlyphMark from './GlyphMark';

export default function UploadArea({ onFileSelect, recentDocuments, onLoadRecent, onDeleteRecent, error, loading }) {
  const [isDragging, setIsDragging] = useState(false);
  const [localError, setLocalError] = useState(null);

  // One PDF opens as is; several files, or images, are combined into one
  // document in the order given.
  const pick = list => {
    const files = Array.from(list || []);
    if (!files.length) return;
    const bad = files.find(f => !isPdfFile(f) && !isImageFile(f));
    if (bad) { setLocalError(`${bad.name} is not a PDF or an image.`); return; }
    setLocalError(null);
    onFileSelect(files);
  };

  const formatDate = iso => new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  const formatSize = bytes => (!bytes ? '' : bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(0)} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`);
  const shownError = localError || error;

  return (
    <div className="flex flex-1 flex-col items-center overflow-y-auto p-8">
      <div className="my-auto flex w-full max-w-xl flex-col items-center py-8">
        <div className="mb-10 flex flex-col items-center text-center">
          <GlyphMark size={52} className="mb-4 shadow-lg" />
          <h1 className="mb-2 text-4xl font-bold tracking-tight">Glyph</h1>
          <p className="text-lg text-neutral-400">Edit, sign, fill and merge PDFs, all in your browser</p>
        </div>

        <label
          onDragOver={e => { e.preventDefault(); setIsDragging(true); }}
          onDragLeave={e => { e.preventDefault(); setIsDragging(false); }}
          onDrop={e => { e.preventDefault(); setIsDragging(false); pick(e.dataTransfer.files); }}
          className={`flex h-60 w-full cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed transition-all
            ${isDragging ? 'border-white bg-white/5' : 'border-neutral-700 hover:border-neutral-500 hover:bg-neutral-900'}`}
        >
          <input type="file" multiple accept=".pdf,application/pdf,image/*" onChange={e => { pick(e.target.files); e.target.value = ''; }} className="hidden" />
          <div className={`mb-4 rounded-full p-4 ${isDragging ? 'bg-white/10' : 'bg-neutral-800'}`}>
            {loading ? <Loader2 size={36} className="animate-spin text-neutral-400" /> : <Upload size={36} className="text-neutral-400" />}
          </div>
          <p className="mb-1 text-lg font-medium">{loading ? 'Opening…' : 'Drop a PDF here or click to browse'}</p>
          <p className="text-sm text-neutral-500">Images and several files are combined into one PDF. Your files never leave this device.</p>
        </label>

        {shownError && (
          <div role="alert" className="mt-4 flex w-full items-start gap-2 rounded-lg border border-red-900 bg-red-950/60 px-3 py-2 text-sm text-red-200">
            <AlertCircle size={16} className="mt-0.5 shrink-0" />{shownError}
          </div>
        )}

        <div className="mt-8 grid w-full grid-cols-3 gap-3">
          {[
            { icon: PenTool, title: 'Annotate & sign', text: 'Text, highlights, shapes, drawings, signatures' },
            { icon: Layers, title: 'Organise pages', text: 'Reorder, rotate, merge, split, fill forms' },
            { icon: Lock, title: 'Private', text: 'Processed locally, saved in your browser' },
          ].map(f => (
            <div key={f.title} className="rounded-lg border border-neutral-800 bg-neutral-900 p-3">
              <f.icon size={18} className="mb-2 text-neutral-400" />
              <p className="text-sm font-medium">{f.title}</p>
              <p className="mt-0.5 text-xs leading-snug text-neutral-500">{f.text}</p>
            </div>
          ))}
        </div>

        {recentDocuments?.length > 0 && (
          <div className="mt-8 w-full">
            <div className="mb-3 flex items-center gap-2">
              <Clock size={14} className="text-neutral-500" />
              <span className="text-xs uppercase tracking-wide text-neutral-500">Continue editing</span>
            </div>
            <div className="space-y-2">
              {recentDocuments.slice(0, 8).map(doc => (
                <div key={doc.id} onClick={() => onLoadRecent(doc)} role="button" tabIndex={0}
                  onKeyDown={e => e.key === 'Enter' && onLoadRecent(doc)}
                  className="group flex cursor-pointer items-center gap-3 rounded-lg border border-neutral-800 bg-neutral-900 p-3 hover:border-neutral-700">
                  <FileText size={18} className="text-neutral-500" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm">{doc.name}</p>
                    <p className="text-xs text-neutral-500">
                      {formatDate(doc.updatedAt || doc.createdAt)} · {doc.pageCount} page{doc.pageCount === 1 ? '' : 's'} · {formatSize(doc.data?.length || doc.size)}
                    </p>
                  </div>
                  <button title="Remove from this browser" onClick={e => { e.stopPropagation(); onDeleteRecent(doc.id); }}
                    className="p-1 text-neutral-500 opacity-0 hover:text-red-400 group-hover:opacity-100">
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
