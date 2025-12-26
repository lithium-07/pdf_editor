import { useState, useEffect } from 'react';
import { X, Scissors, Download } from 'lucide-react';
import { splitPDF, extractPages, downloadPDF } from '../utils/pdfUtils';

export default function SplitModal({ isOpen, onClose, pdfBytes, totalPages, fileName }) {
  const [mode, setMode] = useState('range');
  const [ranges, setRanges] = useState([{ start: 0, end: 0 }]);
  const [selected, setSelected] = useState([]);
  const [everyN, setEveryN] = useState(1);
  const [processing, setProcessing] = useState(false);
  const [results, setResults] = useState([]);

  useEffect(() => {
    if (isOpen) {
      setRanges([{ start: 0, end: totalPages - 1 }]);
      setSelected([]);
      setResults([]);
    }
  }, [isOpen, totalPages]);

  const handleSplit = async () => {
    setProcessing(true);
    try {
      let res;
      if (mode === 'range') {
        res = await splitPDF(pdfBytes, ranges.filter(r => r.start <= r.end));
      } else if (mode === 'extract') {
        res = await extractPages(pdfBytes, selected);
      } else {
        const pageRanges = [];
        for (let i = 0; i < totalPages; i += everyN) {
          pageRanges.push({ start: i, end: Math.min(i + everyN - 1, totalPages - 1), name: `part_${Math.floor(i / everyN) + 1}.pdf` });
        }
        res = await splitPDF(pdfBytes, pageRanges);
      }
      setResults(res);
    } catch (err) {
      alert('Error splitting');
    }
    setProcessing(false);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div className="bg-neutral-900 border border-neutral-800 rounded-xl w-full max-w-lg">
        <div className="flex items-center justify-between p-4 border-b border-neutral-800">
          <div className="flex items-center gap-2"><Scissors size={18} /> <span className="font-semibold">Split PDF</span></div>
          <button onClick={onClose} className="p-1 hover:bg-neutral-800 rounded"><X size={18} /></button>
        </div>

        <div className="flex border-b border-neutral-800">
          {['range', 'extract', 'every'].map(m => (
            <button key={m} onClick={() => setMode(m)}
              className={`flex-1 py-2 text-sm ${mode === m ? 'bg-neutral-800 text-white' : 'text-neutral-400'}`}>
              {m === 'range' ? 'By Range' : m === 'extract' ? 'Extract Pages' : 'Split Every N'}
            </button>
          ))}
        </div>

        <div className="p-4 max-h-64 overflow-y-auto">
          {results.length > 0 ? (
            <div className="space-y-2">
              {results.map((r, i) => (
                <div key={i} className="flex items-center justify-between p-2 bg-neutral-800 rounded">
                  <span className="text-sm">{r.name}</span>
                  <button onClick={() => downloadPDF(r.bytes, r.name)} className="px-2 py-1 text-xs bg-neutral-700 rounded flex items-center gap-1">
                    <Download size={12} /> Download
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <>
              {mode === 'range' && (
                <div className="space-y-2">
                  {ranges.map((r, i) => (
                    <div key={i} className="flex gap-2">
                      <input type="number" min={1} max={totalPages} value={r.start + 1}
                        onChange={e => { const arr = [...ranges]; arr[i].start = parseInt(e.target.value) - 1 || 0; setRanges(arr); }}
                        className="w-20 p-2 bg-neutral-800 rounded border border-neutral-700 text-sm" placeholder="From" />
                      <input type="number" min={1} max={totalPages} value={r.end + 1}
                        onChange={e => { const arr = [...ranges]; arr[i].end = parseInt(e.target.value) - 1 || 0; setRanges(arr); }}
                        className="w-20 p-2 bg-neutral-800 rounded border border-neutral-700 text-sm" placeholder="To" />
                    </div>
                  ))}
                  <button onClick={() => setRanges([...ranges, { start: 0, end: 0 }])} className="text-xs text-neutral-400 hover:text-white">+ Add range</button>
                </div>
              )}
              {mode === 'extract' && (
                <div className="flex flex-wrap gap-1">
                  {Array.from({ length: totalPages }, (_, i) => (
                    <button key={i} onClick={() => setSelected(s => s.includes(i) ? s.filter(x => x !== i) : [...s, i].sort((a, b) => a - b))}
                      className={`w-9 h-9 rounded text-sm ${selected.includes(i) ? 'bg-white text-black' : 'bg-neutral-800'}`}>{i + 1}</button>
                  ))}
                </div>
              )}
              {mode === 'every' && (
                <div className="flex items-center gap-2">
                  <span className="text-sm">Split every</span>
                  <input type="number" min={1} max={totalPages} value={everyN} onChange={e => setEveryN(Math.max(1, parseInt(e.target.value) || 1))}
                    className="w-16 p-2 bg-neutral-800 rounded border border-neutral-700 text-sm text-center" />
                  <span className="text-sm">pages</span>
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex justify-end gap-2 p-4 border-t border-neutral-800">
          <button onClick={() => { setResults([]); onClose(); }} className="px-3 py-2 text-sm hover:bg-neutral-800 rounded">
            {results.length > 0 ? 'Close' : 'Cancel'}
          </button>
          {results.length === 0 && (
            <button onClick={handleSplit} disabled={processing || (mode === 'extract' && !selected.length)}
              className="px-4 py-2 bg-white text-black rounded font-medium text-sm disabled:opacity-50">
              {processing ? 'Splitting...' : 'Split'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
