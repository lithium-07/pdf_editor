import { useEffect } from 'react';
import { PALETTE } from '../lib/colors';
import { X, AlertCircle, CheckCircle2, Info } from 'lucide-react';

export function Modal({ title, icon: Icon, onClose, children, footer, width = 'max-w-lg' }) {
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-label={title} className={`flex max-h-[90vh] w-full ${width} flex-col rounded-xl border border-neutral-800 bg-neutral-900 shadow-2xl`}>
        <div className="flex items-center justify-between border-b border-neutral-800 px-4 py-3">
          <div className="flex items-center gap-2 font-semibold">{Icon && <Icon size={18} />}{title}</div>
          <button onClick={onClose} className="rounded p-1 hover:bg-neutral-800" aria-label="Close"><X size={18} /></button>
        </div>
        <div className="overflow-y-auto">{children}</div>
        {footer && <div className="flex items-center justify-end gap-2 border-t border-neutral-800 px-4 py-3">{footer}</div>}
      </div>
    </div>
  );
}

export function Button({ variant = 'ghost', className = '', ...props }) {
  const styles = {
    primary: 'bg-white text-black hover:bg-neutral-200 font-medium',
    ghost: 'hover:bg-neutral-800 text-neutral-200',
    subtle: 'bg-neutral-800 hover:bg-neutral-700 text-neutral-100',
    danger: 'bg-red-600/90 hover:bg-red-600 text-white',
  };
  return (
    <button
      {...props}
      className={`inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-sm transition-colors disabled:pointer-events-none disabled:opacity-40 ${styles[variant]} ${className}`}
    />
  );
}


export function ColorPicker({ value, onChange, colors = PALETTE, allowNone = false, label }) {
  return (
    <div>
      {label && <div className="mb-1.5 text-xs text-neutral-400">{label}</div>}
      <div className="flex flex-wrap items-center gap-1.5">
        {allowNone && (
          <button
            title="None"
            onClick={() => onChange(null)}
            className={`relative h-6 w-6 overflow-hidden rounded-full border bg-white ${value == null ? 'ring-2 ring-blue-500 ring-offset-1 ring-offset-neutral-900' : 'border-neutral-600'}`}
          >
            <span className="absolute left-1/2 top-[-2px] h-7 w-0.5 -translate-x-1/2 rotate-45 bg-red-500" />
          </button>
        )}
        {colors.map(c => (
          <button
            key={c}
            title={c}
            onClick={() => onChange(c)}
            className={`h-6 w-6 rounded-full border border-neutral-600 ${value?.toLowerCase() === c ? 'ring-2 ring-blue-500 ring-offset-1 ring-offset-neutral-900' : ''}`}
            style={{ backgroundColor: c }}
          />
        ))}
        <label title="Custom colour" className="relative h-6 w-6 cursor-pointer overflow-hidden rounded-full border border-neutral-600" style={{ background: 'conic-gradient(red, yellow, lime, aqua, blue, magenta, red)' }}>
          <input type="color" value={value || '#000000'} onChange={e => onChange(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" />
        </label>
      </div>
    </div>
  );
}

export function Slider({ label, value, min, max, step = 1, onChange, unit = '' }) {
  return (
    <label className="block">
      <div className="mb-1 flex justify-between text-xs text-neutral-400"><span>{label}</span><span>{value}{unit}</span></div>
      <input type="range" min={min} max={max} step={step} value={value} onChange={e => onChange(Number(e.target.value))} className="w-full accent-blue-500" />
    </label>
  );
}

export function Segmented({ value, options, onChange }) {
  return (
    <div className="flex rounded-md bg-neutral-800 p-0.5">
      {options.map(o => (
        <button
          key={String(o.value)}
          title={o.title || o.label}
          onClick={() => onChange(o.value)}
          className={`flex-1 rounded px-2 py-1 text-xs ${value === o.value ? 'bg-neutral-600 text-white' : 'text-neutral-400 hover:text-neutral-200'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toasts({ toasts, dismiss }) {
  const icons = { error: AlertCircle, success: CheckCircle2, info: Info };
  return (
    <div className="pointer-events-none fixed bottom-4 left-1/2 z-[60] flex -translate-x-1/2 flex-col items-center gap-2">
      {toasts.map(t => {
        const Icon = icons[t.kind] || Info;
        return (
          <div key={t.id} role="status" onClick={() => dismiss(t.id)}
            className={`pointer-events-auto flex max-w-md items-center gap-2 rounded-lg border px-3 py-2 text-sm shadow-xl ${t.kind === 'error' ? 'border-red-800 bg-red-950 text-red-100' : 'border-neutral-700 bg-neutral-800 text-neutral-100'}`}>
            <Icon size={16} className="shrink-0" />{t.message}
          </div>
        );
      })}
    </div>
  );
}
