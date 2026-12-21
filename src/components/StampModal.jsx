import { useState } from 'react';
import { Hash, Stamp } from 'lucide-react';
import { Modal, Button, Segmented, Slider, ColorPicker } from './ui';
import { NUMBER_FORMATS, POSITIONS } from '../lib/stamps';

// Page numbers and watermarks. Both are added as ordinary text items, so they
// can be moved, restyled or deleted afterwards, and undone as one step.
export default function StampModal({ kind, onClose, onApply }) {
  const [opts, setOpts] = useState(kind === 'numbers'
    ? { format: 'pageOf', position: 'bottom-center', fontSize: 10, margin: 28, startAt: 1, skipFirst: false, color: '#111827' }
    : { text: 'CONFIDENTIAL', fontSize: 64, color: '#9ca3af', opacity: 0.35, bold: true });
  const set = patch => setOpts(o => ({ ...o, ...patch }));
  const numbers = kind === 'numbers';

  return (
    <Modal title={numbers ? 'Add page numbers' : 'Add watermark'} icon={numbers ? Hash : Stamp} onClose={onClose} width="max-w-md"
      footer={<>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={!numbers && !opts.text.trim()} onClick={() => onApply(opts)}>Add to all pages</Button>
      </>}>
      <div className="space-y-5 p-4">
        {numbers ? (
          <>
            <div>
              <div className="mb-1.5 text-xs text-neutral-400">Format</div>
              <Segmented value={opts.format} onChange={format => set({ format })}
                options={Object.entries(NUMBER_FORMATS).map(([k, f]) => ({ value: k, label: f.label }))} />
            </div>
            <div>
              <div className="mb-1.5 text-xs text-neutral-400">Position</div>
              <div className="grid w-40 grid-cols-3 gap-x-1 gap-y-10 rounded-md border border-neutral-700 p-1">
                {POSITIONS.map(p => (
                  <button key={p} title={p} onClick={() => set({ position: p })}
                    className={`h-7 rounded ${opts.position === p ? 'bg-blue-500' : 'bg-neutral-800 hover:bg-neutral-700'}`} />
                ))}
              </div>
            </div>
            <Slider label="Size" value={opts.fontSize} min={6} max={24} unit="pt" onChange={fontSize => set({ fontSize })} />
            <Slider label="Distance from edge" value={opts.margin} min={10} max={72} unit="pt" onChange={margin => set({ margin })} />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={opts.skipFirst} onChange={e => set({ skipFirst: e.target.checked })} className="accent-blue-500" />
              Skip the first page (cover)
            </label>
            <label className="flex items-center gap-2 text-sm">
              Start at
              <input type="number" min={1} value={opts.startAt} onChange={e => set({ startAt: Math.max(1, Number(e.target.value) || 1) })}
                className="w-16 rounded-md border border-neutral-700 bg-neutral-800 p-1.5 text-center" />
            </label>
            <ColorPicker label="Colour" value={opts.color} onChange={color => set({ color })} />
          </>
        ) : (
          <>
            <input autoFocus value={opts.text} onChange={e => set({ text: e.target.value })}
              className="w-full rounded-md border border-neutral-700 bg-neutral-800 px-3 py-2" />
            <Slider label="Size" value={opts.fontSize} min={16} max={160} unit="pt" onChange={fontSize => set({ fontSize })} />
            <Slider label="Opacity" value={Math.round(opts.opacity * 100)} min={5} max={100} unit="%" onChange={v => set({ opacity: v / 100 })} />
            <ColorPicker label="Colour" value={opts.color} onChange={color => set({ color })} />
          </>
        )}
      </div>
    </Modal>
  );
}
