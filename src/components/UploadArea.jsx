import { useState } from 'react';
import { Upload, FileText, Clock, Trash2 } from 'lucide-react';

export default function UploadArea({ onFileSelect, recentDocuments, onLoadRecent, onDeleteRecent }) {
  const [isDragging, setIsDragging] = useState(false);

  const handleDragOver = (e) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file?.type === 'application/pdf') {
      onFileSelect(file);
    }
  };

  const handleChange = (e) => {
    const file = e.target.files[0];
    if (file) onFileSelect(file);
  };

  const formatDate = (dateString) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
    });
  };

  const formatSize = (bytes) => {
    if (!bytes) return '';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  };

  return (
    <div className="flex-1 flex flex-col items-center justify-center p-8">
      <div className="text-center mb-10">
        <h1 className="text-4xl font-bold mb-3">PDF Studio</h1>
        <p className="text-lg text-neutral-400">Edit, sign, merge PDFs — all locally in your browser</p>
      </div>

      <label
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`
          flex flex-col items-center justify-center w-full max-w-xl h-64
          border-2 border-dashed rounded-xl cursor-pointer transition-all
          ${isDragging ? 'border-white bg-white/5' : 'border-neutral-700 hover:border-neutral-500 hover:bg-neutral-900'}
        `}
      >
        <input type="file" accept=".pdf" onChange={handleChange} className="hidden" />
        <div className={`p-4 rounded-full mb-4 ${isDragging ? 'bg-white/10' : 'bg-neutral-800'}`}>
          <Upload size={36} className="text-neutral-400" />
        </div>
        <p className="text-lg font-medium mb-1">Drop PDF here or click to browse</p>
        <p className="text-sm text-neutral-500">Supports PDF files up to 100MB</p>
      </label>

      <div className="grid grid-cols-3 gap-4 max-w-xl mt-8 w-full">
        {[
          { icon: '✍️', title: 'Sign & Annotate' },
          { icon: '📑', title: 'Merge & Split' },
          { icon: '🔒', title: '100% Private' },
        ].map((f, i) => (
          <div key={i} className="p-3 bg-neutral-900 rounded-lg border border-neutral-800 text-center">
            <span className="text-xl">{f.icon}</span>
            <p className="text-sm mt-1">{f.title}</p>
          </div>
        ))}
      </div>

      {recentDocuments?.length > 0 && (
        <div className="w-full max-w-xl mt-8">
          <div className="flex items-center gap-2 mb-3">
            <Clock size={14} className="text-neutral-500" />
            <span className="text-xs text-neutral-500 uppercase tracking-wide">Recent</span>
          </div>
          <div className="space-y-2">
            {recentDocuments.slice(0, 3).map((doc) => (
              <div
                key={doc.id}
                onClick={() => onLoadRecent(doc)}
                className="flex items-center gap-3 p-3 bg-neutral-900 rounded-lg border border-neutral-800 hover:border-neutral-700 cursor-pointer group"
              >
                <FileText size={18} className="text-neutral-500" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm truncate">{doc.name}</p>
                  <p className="text-xs text-neutral-500">{formatDate(doc.createdAt)} • {formatSize(doc.size)}</p>
                </div>
                <button
                  onClick={(e) => { e.stopPropagation(); onDeleteRecent(doc.id); }}
                  className="p-1 opacity-0 group-hover:opacity-100 text-neutral-500 hover:text-red-400"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
