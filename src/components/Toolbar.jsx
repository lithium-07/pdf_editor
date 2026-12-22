import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  RotateCw, RotateCcw, Trash2, Download, FilePlus, Scissors, ZoomIn, ZoomOut, Undo2, Redo2,
  FilePlus2, MoreHorizontal, Hash, Stamp, Printer, Loader2, Check, Maximize2, Search, ImageDown,
} from 'lucide-react';
import { TOOLS } from '../lib/tools';

const ZOOM_PRESETS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];

function IconButton({ icon: Icon, label, onClick, disabled, active, shortcut }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={shortcut ? `${label} (${shortcut})` : label}
      aria-label={label}
      aria-pressed={active}
      className={`rounded-md p-2 transition-colors disabled:opacity-30 ${active ? 'bg-white text-black' : 'text-neutral-200 hover:bg-neutral-800'}`}
    >
      <Icon size={18} />
    </button>
  );
}

function Divider() {
  return <div className="mx-1 h-6 w-px shrink-0 bg-neutral-800" />;
}

const MENU_WIDTH = 224; // w-56

function Menu({ label, icon: Icon, items }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null);
  const btnRef = useRef(null);
  const menuRef = useRef(null);

  useLayoutEffect(() => {
    if (!open) return undefined;
    const place = () => {
      const r = btnRef.current?.getBoundingClientRect();
      if (!r) return;
      const right = Math.max(8, Math.min(window.innerWidth - r.right, window.innerWidth - MENU_WIDTH - 8));
      setPos({ top: r.bottom + 4, right });
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const closeOutside = e => {
      if (!btnRef.current?.contains(e.target) && !menuRef.current?.contains(e.target)) setOpen(false);
    };
    const onKey = e => { if (e.key === 'Escape') setOpen(false); };
    const onScroll = e => { if (!menuRef.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', closeOutside);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('mousedown', closeOutside);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [open]);

  return (
    <div className="relative">
      <button ref={btnRef} onClick={() => setOpen(o => !o)} title={label} aria-label={label} className="flex items-center gap-1.5 rounded-md px-2.5 py-2 text-sm text-neutral-200 hover:bg-neutral-800" aria-haspopup="menu" aria-expanded={open}>
        <Icon size={16} /><span className="hidden lg:inline">{label}</span>
      </button>
      {open && pos && createPortal(
        <div
          ref={menuRef}
          role="menu"
          style={{ top: pos.top, right: pos.right }}
          className="fixed z-40 w-56 rounded-lg border border-neutral-800 bg-neutral-900 py-1 shadow-2xl"
        >
          {items.map(it => (
            <button key={it.label} role="menuitem" disabled={it.disabled} onClick={() => { setOpen(false); it.onClick(); }}
              className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm text-neutral-200 hover:bg-neutral-800 disabled:opacity-40">
              <it.icon size={15} className="text-neutral-400" />{it.label}
            </button>
          ))}
        </div>,
        document.body,
      )}
    </div>
  );
}

export default function Toolbar({
  tool, setTool, zoom, setZoom, fitWidth, onUndo, onRedo, canUndo, canRedo,
  onRotate, onDeletePage, onInsertPage, canDeletePage,
  onMerge, onSplit, onPageNumbers, onWatermark, onPrint, onDownload, saveState, busy, onSearch, onExportImages,
}) {
  const zoomLabel = `${Math.round(zoom * 100)}%`;
  return (
    <div className="flex items-center gap-0.5 overflow-x-auto border-b border-neutral-800 bg-neutral-900 px-2 py-1.5">
      <IconButton icon={Undo2} label="Undo" shortcut="⌘Z" onClick={onUndo} disabled={!canUndo} />
      <IconButton icon={Redo2} label="Redo" shortcut="⇧⌘Z" onClick={onRedo} disabled={!canRedo} />
      <Divider />
      {TOOLS.map(t => (
        <IconButton key={t.id} icon={t.icon} label={t.label} shortcut={t.key} active={tool === t.id} onClick={() => setTool(t.id)} />
      ))}
      <Divider />
      <IconButton icon={RotateCcw} label="Rotate page left" onClick={() => onRotate(-90)} />
      <IconButton icon={RotateCw} label="Rotate page right" onClick={() => onRotate(90)} />
      <IconButton icon={FilePlus2} label="Insert blank page after this one" onClick={onInsertPage} />
      <IconButton icon={Trash2} label="Delete page" onClick={onDeletePage} disabled={!canDeletePage} />
      <Divider />
      <IconButton icon={ZoomOut} label="Zoom out" shortcut="⌘−" onClick={() => setZoom(Math.max(0.25, zoom / 1.2))} />
      <select
        value=""
        onChange={e => (e.target.value === 'fit' ? fitWidth() : setZoom(Number(e.target.value)))}
        className="w-[70px] cursor-pointer rounded-md bg-transparent px-1 py-1.5 text-center text-sm text-neutral-300 hover:bg-neutral-800"
        aria-label="Zoom"
      >
        <option value="" hidden>{zoomLabel}</option>
        <option value="fit">Fit width</option>
        {ZOOM_PRESETS.map(z => <option key={z} value={z}>{Math.round(z * 100)}%</option>)}
      </select>
      <IconButton icon={ZoomIn} label="Zoom in" shortcut="⌘+" onClick={() => setZoom(Math.min(4, zoom * 1.2))} />
      <IconButton icon={Maximize2} label="Fit width" shortcut="⌘0" onClick={fitWidth} />
      <Divider />
      <IconButton icon={Search} label="Search" shortcut="⌘F" onClick={onSearch} />

      <div className="ml-auto flex items-center gap-1 pl-2">
        <span className="flex items-center gap-1 whitespace-nowrap px-2 text-xs text-neutral-500" aria-live="polite">
          {busy ? <><Loader2 size={13} className="animate-spin" />{busy}</> :
            saveState === 'saved' ? <><Check size={13} />Saved in browser</> : 'Saving…'}
        </span>
        <Menu label="Pages" icon={Scissors} items={[
          { label: 'Merge with PDFs or images…', icon: FilePlus, onClick: onMerge },
          { label: 'Split or extract pages…', icon: Scissors, onClick: onSplit },
        ]} />
        <Menu label="More" icon={MoreHorizontal} items={[
          { label: 'Add page numbers…', icon: Hash, onClick: onPageNumbers },
          { label: 'Add watermark…', icon: Stamp, onClick: onWatermark },
          { label: 'Export pages as images…', icon: ImageDown, onClick: onExportImages },
          { label: 'Print…', icon: Printer, onClick: onPrint },
        ]} />
        <button onClick={onDownload} className="flex items-center gap-1.5 rounded-md bg-white px-3.5 py-2 text-sm font-medium text-black hover:bg-neutral-200">
          <Download size={16} /> Download
        </button>
      </div>
    </div>
  );
}
