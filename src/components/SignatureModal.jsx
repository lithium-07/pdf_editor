import { useEffect, useRef, useState } from 'react';
import { Pen, Type, Upload, Save, X, Check, PenTool } from 'lucide-react';
import { saveSignature, getAllSignatures, deleteSignature } from '../utils/storage';
import { Modal, Button } from './ui';

const INKS = ['#111827', '#1e3a8a', '#1d4ed8'];
const SCRIPT_FONTS = [
  { label: 'Script', css: '"Snell Roundhand", "Segoe Script", "Brush Script MT", cursive' },
  { label: 'Brush', css: '"Brush Script MT", "Segoe Script", cursive' },
  { label: 'Hand', css: '"Bradley Hand", "Comic Sans MS", cursive' },
];

// Crop a canvas to its non-transparent pixels and return a PNG data URL.
function trimmedPng(canvas, pad = 6) {
  const ctx = canvas.getContext('2d');
  const { width, height } = canvas;
  const data = ctx.getImageData(0, 0, width, height).data;
  let minX = width, minY = height, maxX = -1, maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > 8) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  minX = Math.max(0, minX - pad); minY = Math.max(0, minY - pad);
  maxX = Math.min(width - 1, maxX + pad); maxY = Math.min(height - 1, maxY + pad);
  const out = document.createElement('canvas');
  out.width = maxX - minX + 1;
  out.height = maxY - minY + 1;
  out.getContext('2d').drawImage(canvas, minX, minY, out.width, out.height, 0, 0, out.width, out.height);
  return out.toDataURL('image/png');
}

function DrawPad({ color, padRef, onDirty }) {
  const drawing = useRef(false);
  const last = useRef(null);

  useEffect(() => {
    const c = padRef.current;
    const ratio = window.devicePixelRatio || 1;
    c.width = c.clientWidth * ratio;
    c.height = c.clientHeight * ratio;
    const ctx = c.getContext('2d');
    ctx.scale(ratio, ratio);
  }, [padRef]);

  const point = e => {
    const r = padRef.current.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top, p: e.pressure || 0.5 };
  };
  const down = e => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = true;
    last.current = point(e);
  };
  const move = e => {
    if (!drawing.current) return;
    const p = point(e);
    const ctx = padRef.current.getContext('2d');
    ctx.strokeStyle = color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 1.6 + p.p * 2.2;
    ctx.beginPath();
    ctx.moveTo(last.current.x, last.current.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    last.current = p;
    onDirty(true);
  };
  const up = () => { drawing.current = false; };

  return (
    <canvas ref={padRef} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      className="h-44 w-full cursor-crosshair touch-none rounded-lg bg-white" />
  );
}

export default function SignatureModal({ onClose, onInsert }) {
  const [mode, setMode] = useState('draw');
  const [saved, setSaved] = useState([]);
  const [color, setColor] = useState(INKS[0]);
  const [typed, setTyped] = useState('');
  const [font, setFont] = useState(SCRIPT_FONTS[0].css);
  const [uploaded, setUploaded] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [remember, setRemember] = useState(true);
  const padRef = useRef(null);

  useEffect(() => {
    getAllSignatures().then(list => {
      setSaved(list);
      if (list.length) setMode('saved');
    });
  }, []);

  const clearPad = () => {
    const c = padRef.current;
    c?.getContext('2d').clearRect(0, 0, c.width, c.height);
    setDirty(false);
  };

  const typedPng = () => {
    if (!typed.trim()) return null;
    const c = document.createElement('canvas');
    c.width = 1200; c.height = 300;
    const ctx = c.getContext('2d');
    ctx.font = `120px ${font}`;
    ctx.fillStyle = color;
    ctx.textBaseline = 'middle';
    ctx.fillText(typed, 30, 150, 1140);
    return trimmedPng(c);
  };

  const current = () => {
    if (mode === 'draw') return dirty ? trimmedPng(padRef.current) : null;
    if (mode === 'type') return typedPng();
    if (mode === 'upload') return uploaded;
    return null;
  };

  const insert = async () => {
    const data = current();
    if (!data) return;
    if (remember) await saveSignature({ name: mode === 'type' ? typed : `Signature ${saved.length + 1}`, data });
    onInsert(data);
  };

  const readUpload = f => {
    if (!f) return;
    const reader = new FileReader();
    reader.onload = ev => {
      // Re-encode as PNG so the exporter can embed it whatever the source format.
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = img.naturalWidth; c.height = img.naturalHeight;
        c.getContext('2d').drawImage(img, 0, 0);
        setUploaded(c.toDataURL('image/png'));
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(f);
  };

  const tabs = [
    { id: 'draw', icon: Pen, label: 'Draw' },
    { id: 'type', icon: Type, label: 'Type' },
    { id: 'upload', icon: Upload, label: 'Upload' },
    { id: 'saved', icon: Save, label: `Saved${saved.length ? ` (${saved.length})` : ''}` },
  ];
  const canInsert = mode === 'draw' ? dirty : mode === 'type' ? !!typed.trim() : mode === 'upload' ? !!uploaded : false;

  return (
    <Modal title="Add signature" icon={PenTool} onClose={onClose}
      footer={mode !== 'saved' && (
        <>
          <label className="mr-auto flex items-center gap-2 text-sm text-neutral-400">
            <input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} className="accent-blue-500" />
            Remember for next time
          </label>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={insert} disabled={!canInsert}><Check size={16} />Insert</Button>
        </>
      )}>
      <div className="flex border-b border-neutral-800">
        {tabs.map(t => (
          <button key={t.id} onClick={() => setMode(t.id)}
            className={`flex flex-1 items-center justify-center gap-1.5 py-2.5 text-sm ${mode === t.id ? 'bg-neutral-800 text-white' : 'text-neutral-400 hover:text-neutral-200'}`}>
            <t.icon size={14} />{t.label}
          </button>
        ))}
      </div>
      <div className="space-y-3 p-4">
        {(mode === 'draw' || mode === 'type') && (
          <div className="flex items-center gap-2">
            {INKS.map(c => (
              <button key={c} title={c} onClick={() => setColor(c)} style={{ backgroundColor: c }}
                className={`h-6 w-6 rounded-full border border-neutral-600 ${color === c ? 'ring-2 ring-blue-500 ring-offset-2 ring-offset-neutral-900' : ''}`} />
            ))}
            {mode === 'draw' && <Button variant="subtle" className="ml-auto" onClick={clearPad}>Clear</Button>}
          </div>
        )}
        {mode === 'draw' && (
          <>
            <DrawPad color={color} padRef={padRef} onDirty={setDirty} />
            <p className="text-xs text-neutral-500">Sign with your mouse, trackpad, finger or pen.</p>
          </>
        )}
        {mode === 'type' && (
          <>
            <input autoFocus value={typed} onChange={e => setTyped(e.target.value)} placeholder="Type your name"
              className="w-full rounded-md border border-neutral-700 bg-neutral-800 px-3 py-2" />
            <div className="grid grid-cols-3 gap-2">
              {SCRIPT_FONTS.map(f => (
                <button key={f.label} onClick={() => setFont(f.css)}
                  className={`truncate rounded-lg bg-white px-2 py-3 text-2xl ${font === f.css ? 'ring-2 ring-blue-500' : ''}`}
                  style={{ fontFamily: f.css, color }}>{typed || 'Signature'}</button>
              ))}
            </div>
          </>
        )}
        {mode === 'upload' && (
          <label className="flex h-40 cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-neutral-700 hover:border-neutral-500">
            {uploaded ? <img src={uploaded} alt="Uploaded signature" className="max-h-32 bg-white" /> : (
              <><Upload size={24} className="mb-2 text-neutral-500" /><span className="text-sm text-neutral-400">Upload an image of your signature</span><span className="mt-1 text-xs text-neutral-500">PNG with a transparent background works best</span></>
            )}
            <input type="file" accept="image/*" className="hidden" onChange={e => readUpload(e.target.files[0])} />
          </label>
        )}
        {mode === 'saved' && (
          saved.length === 0 ? <p className="py-8 text-center text-sm text-neutral-500">No saved signatures yet.</p> : (
            <div className="grid grid-cols-2 gap-2">
              {saved.map(s => (
                <div key={s.id} onClick={() => onInsert(s.data)} role="button" tabIndex={0}
                  onKeyDown={e => e.key === 'Enter' && onInsert(s.data)}
                  className="group relative cursor-pointer rounded-lg bg-white p-3 hover:ring-2 hover:ring-blue-500">
                  <img src={s.data} alt={s.name} className="h-14 w-full object-contain" />
                  <button title="Delete saved signature" onClick={e => { e.stopPropagation(); deleteSignature(s.id).then(() => getAllSignatures().then(setSaved)); }}
                    className="absolute right-1 top-1 rounded-full bg-red-600 p-0.5 text-white opacity-0 group-hover:opacity-100"><X size={12} /></button>
                </div>
              ))}
            </div>
          )
        )}
      </div>
    </Modal>
  );
}
