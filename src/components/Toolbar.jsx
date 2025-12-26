import {
  MousePointer2, Type, PenTool, Highlighter, Image, RotateCw, RotateCcw,
  Trash2, Download, FilePlus, Scissors, ZoomIn, ZoomOut, Undo, Redo, Save, Eraser
} from 'lucide-react';

const tools = [
  { id: 'select', icon: MousePointer2, label: 'Select' },
  { id: 'text', icon: Type, label: 'Add Text' },
  { id: 'signature', icon: PenTool, label: 'Signature' },
  { id: 'highlight', icon: Highlighter, label: 'Highlight' },
  { id: 'image', icon: Image, label: 'Add Image' },
  { id: 'erase', icon: Eraser, label: 'Erase' },
];

export default function Toolbar({
  activeTool, setActiveTool, onAction, zoom, setZoom,
  onUndo, onRedo, canUndo, canRedo,
  onMerge, onSplit, onCompress, onSave, onDownload, hasDocument
}) {
  return (
    <div className="bg-neutral-900 border-b border-neutral-800 px-3 py-2 flex items-center gap-1 overflow-x-auto">
      <div className="flex items-center gap-0.5 pr-2 border-r border-neutral-800">
        <button onClick={onUndo} disabled={!canUndo} className="p-2 rounded hover:bg-neutral-800 disabled:opacity-30" title="Undo">
          <Undo size={18} />
        </button>
        <button onClick={onRedo} disabled={!canRedo} className="p-2 rounded hover:bg-neutral-800 disabled:opacity-30" title="Redo">
          <Redo size={18} />
        </button>
      </div>

      <div className="flex items-center gap-0.5 px-2 border-r border-neutral-800">
        {tools.map(t => (
          <button
            key={t.id}
            onClick={() => setActiveTool(t.id)}
            disabled={!hasDocument}
            className={`p-2 rounded transition-all ${activeTool === t.id ? 'bg-white text-black' : 'hover:bg-neutral-800 disabled:opacity-30'}`}
            title={t.label}
          >
            <t.icon size={18} />
          </button>
        ))}
      </div>

      <div className="flex items-center gap-0.5 px-2 border-r border-neutral-800">
        <button onClick={() => onAction('rotateLeft')} disabled={!hasDocument} className="p-2 rounded hover:bg-neutral-800 disabled:opacity-30" title="Rotate Left">
          <RotateCcw size={18} />
        </button>
        <button onClick={() => onAction('rotateRight')} disabled={!hasDocument} className="p-2 rounded hover:bg-neutral-800 disabled:opacity-30" title="Rotate Right">
          <RotateCw size={18} />
        </button>
        <button onClick={() => onAction('deletePage')} disabled={!hasDocument} className="p-2 rounded hover:bg-neutral-800 disabled:opacity-30" title="Delete Page">
          <Trash2 size={18} />
        </button>
      </div>

      <div className="flex items-center gap-1 px-2 border-r border-neutral-800">
        <button onClick={() => setZoom(Math.max(0.5, zoom - 0.25))} disabled={!hasDocument} className="p-2 rounded hover:bg-neutral-800 disabled:opacity-30">
          <ZoomOut size={18} />
        </button>
        <span className="text-sm w-12 text-center text-neutral-400">{Math.round(zoom * 100)}%</span>
        <button onClick={() => setZoom(Math.min(3, zoom + 0.25))} disabled={!hasDocument} className="p-2 rounded hover:bg-neutral-800 disabled:opacity-30">
          <ZoomIn size={18} />
        </button>
      </div>

      <div className="flex items-center gap-1 ml-auto">
        <button onClick={onMerge} className="flex items-center gap-1 px-3 py-2 rounded hover:bg-neutral-800 text-sm">
          <FilePlus size={16} /> <span className="hidden sm:inline">Merge</span>
        </button>
        <button onClick={onSplit} disabled={!hasDocument} className="flex items-center gap-1 px-3 py-2 rounded hover:bg-neutral-800 text-sm disabled:opacity-30">
          <Scissors size={16} /> <span className="hidden sm:inline">Split</span>
        </button>
        <button onClick={onSave} disabled={!hasDocument} className="flex items-center gap-1 px-3 py-2 rounded hover:bg-neutral-800 text-sm disabled:opacity-30">
          <Save size={16} />
        </button>
        <button onClick={onDownload} disabled={!hasDocument} className="flex items-center gap-1 px-4 py-2 rounded bg-white text-black font-medium text-sm disabled:opacity-30">
          <Download size={16} /> <span className="hidden sm:inline">Download</span>
        </button>
      </div>
    </div>
  );
}
