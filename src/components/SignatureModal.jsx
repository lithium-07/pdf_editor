import { useState, useRef, useEffect } from 'react';
import { X, Pen, Type, Upload, Trash2, Check, Save } from 'lucide-react';
import { saveSignature, getAllSignatures, deleteSignature } from '../utils/storage';

export default function SignatureModal({ isOpen, onClose, onInsert }) {
  const [mode, setMode] = useState('draw');
  const [saved, setSaved] = useState([]);
  const [name, setName] = useState('');
  const canvasRef = useRef(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [penColor, setPenColor] = useState('#000000');
  const [typedText, setTypedText] = useState('');
  const [uploaded, setUploaded] = useState(null);

  useEffect(() => {
    if (isOpen) getAllSignatures().then(setSaved);
  }, [isOpen]);

  useEffect(() => {
    if (mode === 'draw' && canvasRef.current) {
      const ctx = canvasRef.current.getContext('2d');
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, canvasRef.current.width, canvasRef.current.height);
    }
  }, [mode, isOpen]);

  const startDraw = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    const x = (e.clientX || e.touches?.[0]?.clientX) - rect.left;
    const y = (e.clientY || e.touches?.[0]?.clientY) - rect.top;
    const ctx = canvasRef.current.getContext('2d');
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.strokeStyle = penColor;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    setIsDrawing(true);
  };

  const draw = (e) => {
    if (!isDrawing) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const x = (e.clientX || e.touches?.[0]?.clientX) - rect.left;
    const y = (e.clientY || e.touches?.[0]?.clientY) - rect.top;
    const ctx = canvasRef.current.getContext('2d');
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const stopDraw = () => setIsDrawing(false);

  const clear = () => {
    const ctx = canvasRef.current.getContext('2d');
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, canvasRef.current.width, canvasRef.current.height);
  };

  const getDrawn = () => canvasRef.current.toDataURL('image/png');

  const getTyped = () => {
    const c = document.createElement('canvas');
    c.width = 300; c.height = 100;
    const ctx = c.getContext('2d');
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, 300, 100);
    ctx.font = '36px cursive';
    ctx.fillStyle = '#000';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(typedText, 150, 50);
    return c.toDataURL('image/png');
  };

  const handleInsert = () => {
    let data = mode === 'draw' ? getDrawn() : mode === 'type' ? getTyped() : uploaded;
    if (data) { onInsert(data); onClose(); }
  };

  const handleSave = async () => {
    let data = mode === 'draw' ? getDrawn() : mode === 'type' ? getTyped() : uploaded;
    if (data) {
      await saveSignature({ name: name || `Sig ${saved.length + 1}`, data });
      setName('');
      getAllSignatures().then(setSaved);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div className="bg-neutral-900 border border-neutral-800 rounded-xl w-full max-w-lg">
        <div className="flex items-center justify-between p-4 border-b border-neutral-800">
          <h2 className="font-semibold">Add Signature</h2>
          <button onClick={onClose} className="p-1 hover:bg-neutral-800 rounded"><X size={18} /></button>
        </div>

        <div className="flex border-b border-neutral-800">
          {[{ id: 'draw', icon: Pen }, { id: 'type', icon: Type }, { id: 'upload', icon: Upload }, { id: 'saved', icon: Save }].map(t => (
            <button key={t.id} onClick={() => setMode(t.id)}
              className={`flex-1 py-2 text-sm flex justify-center items-center gap-1 ${mode === t.id ? 'bg-neutral-800 text-white' : 'text-neutral-400'}`}>
              <t.icon size={14} /> {t.id.charAt(0).toUpperCase() + t.id.slice(1)}
            </button>
          ))}
        </div>

        <div className="p-4">
          {mode === 'draw' && (
            <div>
              <div className="flex gap-2 mb-2">
                {['#000', '#1e40af', '#dc2626'].map(c => (
                  <button key={c} onClick={() => setPenColor(c)}
                    className={`w-6 h-6 rounded-full border-2 ${penColor === c ? 'border-white' : 'border-transparent'}`}
                    style={{ backgroundColor: c }} />
                ))}
                <button onClick={clear} className="ml-auto text-xs px-2 py-1 bg-neutral-800 rounded">Clear</button>
              </div>
              <canvas ref={canvasRef} width={450} height={150}
                className="w-full bg-white rounded cursor-crosshair touch-none"
                onMouseDown={startDraw} onMouseMove={draw} onMouseUp={stopDraw} onMouseLeave={stopDraw}
                onTouchStart={startDraw} onTouchMove={draw} onTouchEnd={stopDraw} />
            </div>
          )}
          {mode === 'type' && (
            <div>
              <input type="text" value={typedText} onChange={e => setTypedText(e.target.value)}
                placeholder="Type your name" className="w-full p-2 bg-neutral-800 rounded border border-neutral-700 mb-2" />
              <div className="bg-white rounded p-4 text-center">
                <span style={{ fontFamily: 'cursive', fontSize: 32, color: '#000' }}>{typedText || 'Signature'}</span>
              </div>
            </div>
          )}
          {mode === 'upload' && (
            <label className="flex flex-col items-center justify-center h-32 border-2 border-dashed border-neutral-700 rounded cursor-pointer hover:border-neutral-500">
              {uploaded ? <img src={uploaded} className="max-h-24" /> : <><Upload size={24} className="text-neutral-500 mb-2" /><span className="text-sm text-neutral-400">Upload image</span></>}
              <input type="file" accept="image/*" className="hidden" onChange={e => {
                const f = e.target.files[0];
                if (f) { const r = new FileReader(); r.onload = ev => setUploaded(ev.target.result); r.readAsDataURL(f); }
              }} />
            </label>
          )}
          {mode === 'saved' && (
            <div className="grid grid-cols-2 gap-2">
              {saved.length === 0 ? <p className="col-span-2 text-center text-neutral-500 py-4">No saved signatures</p> :
                saved.map(s => (
                  <div key={s.id} onClick={() => { onInsert(s.data); onClose(); }}
                    className="bg-white rounded p-2 cursor-pointer hover:ring-2 hover:ring-white relative group">
                    <img src={s.data} className="h-12 w-full object-contain" />
                    <button onClick={e => { e.stopPropagation(); deleteSignature(s.id).then(() => getAllSignatures().then(setSaved)); }}
                      className="absolute top-1 right-1 p-0.5 bg-red-500 rounded-full opacity-0 group-hover:opacity-100"><X size={10} /></button>
                  </div>
                ))}
            </div>
          )}
        </div>

        {mode !== 'saved' && (
          <div className="flex items-center justify-between p-4 border-t border-neutral-800">
            <div className="flex items-center gap-2">
              <input type="text" value={name} onChange={e => setName(e.target.value)} placeholder="Name..."
                className="px-2 py-1 text-sm bg-neutral-800 rounded border border-neutral-700 w-28" />
              <button onClick={handleSave} className="px-3 py-1 text-sm bg-neutral-800 rounded hover:bg-neutral-700">Save</button>
            </div>
            <button onClick={handleInsert} className="px-4 py-2 bg-white text-black rounded font-medium flex items-center gap-1">
              <Check size={16} /> Insert
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
