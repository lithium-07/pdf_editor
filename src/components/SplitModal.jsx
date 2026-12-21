import { useState } from 'react';
import { Scissors, Download, Plus, X } from 'lucide-react';
import { splitPDF, extractPages, downloadPDF } from '../utils/pdfUtils';
import { Modal, Button, Segmented } from './ui';
import { parsePageList } from '../lib/pageList';

// Splits the document *with* its edits: `getBytes` returns the exported PDF.
export default function SplitModal({ onClose, getBytes, totalPages, fileName, notify }) {
  const base = fileName.replace(/\.pdf$/i, '');
  const [mode, setMode] = useState('ranges');
  const [ranges, setRanges] = useState([{ start: 1, end: totalPages }]);
  const [selected, setSelected] = useState([]);
  const [pageText, setPageText] = useState('');
  const [everyN, setEveryN] = useState(1);
  const [processing, setProcessing] = useState(false);
  const [results, setResults] = useState([]);

  const updateRange = (i, key, value) => {
    const n = Math.max(1, Math.min(totalPages, Number(value) || 1));
    setRanges(rs => rs.map((r, j) => (j === i ? { ...r, [key]: n } : r)));
  };

  const pickPages = text => {
    setPageText(text);
    const parsed = parsePageList(text, totalPages);
    if (parsed) setSelected(parsed);
  };

  const run = async () => {
    setProcessing(true);
    try {
      const bytes = await getBytes();
      let res;
      if (mode === 'ranges') {
        res = await splitPDF(bytes, ranges.map(r => ({
          start: Math.min(r.start, r.end) - 1,
          end: Math.max(r.start, r.end) - 1,
          name: `${base}_pages_${Math.min(r.start, r.end)}-${Math.max(r.start, r.end)}.pdf`,
        })));
      } else if (mode === 'extract') {
        res = [await extractPages(bytes, selected, `${base}_extract.pdf`)];
      } else {
        const parts = [];
        for (let i = 0; i < totalPages; i += everyN) {
          parts.push({ start: i, end: Math.min(i + everyN - 1, totalPages - 1), name: `${base}_part_${parts.length + 1}.pdf` });
        }
        res = await splitPDF(bytes, parts);
      }
      setResults(res);
    } catch (err) {
      notify(err.message || 'Splitting failed', 'error');
    }
    setProcessing(false);
  };

  const downloadAll = () => results.forEach((r, i) => setTimeout(() => downloadPDF(r.bytes, r.name), i * 250));
  const parsedOk = parsePageList(pageText, totalPages) !== null;
  const canRun = mode === 'extract' ? selected.length > 0 : true;

  return (
    <Modal title="Split or extract pages" icon={Scissors} onClose={onClose}
      footer={results.length ? (
        <>
          <Button onClick={() => setResults([])}>Back</Button>
          {results.length > 1 && <Button variant="subtle" onClick={downloadAll}><Download size={14} />Download all</Button>}
          <Button variant="primary" onClick={onClose}>Done</Button>
        </>
      ) : (
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={run} disabled={processing || !canRun}>{processing ? 'Working…' : mode === 'extract' ? 'Extract' : 'Split'}</Button>
        </>
      )}>
      <div className="space-y-4 p-4">
        {results.length ? (
          <div className="space-y-2">
            {results.map(r => (
              <div key={r.name} className="flex items-center justify-between rounded-md bg-neutral-800 p-2">
                <span className="truncate text-sm">{r.name}</span>
                <Button variant="subtle" onClick={() => downloadPDF(r.bytes, r.name)}><Download size={13} />Download</Button>
              </div>
            ))}
          </div>
        ) : (
          <>
            <Segmented value={mode} onChange={setMode} options={[
              { value: 'ranges', label: 'By range' }, { value: 'extract', label: 'Extract pages' }, { value: 'every', label: 'Every N pages' },
            ]} />
            <p className="text-xs text-neutral-500">Your edits are included in the new files.</p>
            {mode === 'ranges' && (
              <div className="space-y-2">
                {ranges.map((r, i) => (
                  <div key={i} className="flex items-center gap-2 text-sm">
                    <span className="w-14 text-neutral-400">File {i + 1}</span>
                    <span className="text-neutral-500">pages</span>
                    <input type="number" min={1} max={totalPages} value={r.start} onChange={e => updateRange(i, 'start', e.target.value)}
                      className="w-16 rounded-md border border-neutral-700 bg-neutral-800 p-1.5 text-center" aria-label={`File ${i + 1} first page`} />
                    <span className="text-neutral-500">to</span>
                    <input type="number" min={1} max={totalPages} value={r.end} onChange={e => updateRange(i, 'end', e.target.value)}
                      className="w-16 rounded-md border border-neutral-700 bg-neutral-800 p-1.5 text-center" aria-label={`File ${i + 1} last page`} />
                    {ranges.length > 1 && <button title="Remove range" onClick={() => setRanges(rs => rs.filter((_, j) => j !== i))} className="p-1 text-neutral-500 hover:text-red-400"><X size={14} /></button>}
                  </div>
                ))}
                <Button variant="subtle" onClick={() => setRanges(rs => [...rs, { start: 1, end: totalPages }])}><Plus size={14} />Add range</Button>
              </div>
            )}
            {mode === 'extract' && (
              <div className="space-y-3">
                <input value={pageText} onChange={e => pickPages(e.target.value)} placeholder="e.g. 1-3, 5, 8-"
                  className={`w-full rounded-md border bg-neutral-800 px-3 py-2 text-sm ${parsedOk ? 'border-neutral-700' : 'border-red-600'}`} />
                <div className="flex flex-wrap gap-1">
                  {Array.from({ length: totalPages }, (_, i) => (
                    <button key={i} onClick={() => { setPageText(''); setSelected(s => (s.includes(i) ? s.filter(x => x !== i) : [...s, i].sort((a, b) => a - b))); }}
                      className={`h-9 w-9 rounded-md text-sm ${selected.includes(i) ? 'bg-white text-black' : 'bg-neutral-800 hover:bg-neutral-700'}`}>{i + 1}</button>
                  ))}
                </div>
                <p className="text-xs text-neutral-500">{selected.length} page{selected.length === 1 ? '' : 's'} selected → one new PDF</p>
              </div>
            )}
            {mode === 'every' && (
              <div className="flex items-center gap-2 text-sm">
                Split every
                <input type="number" min={1} max={totalPages} value={everyN} onChange={e => setEveryN(Math.max(1, Math.min(totalPages, Number(e.target.value) || 1)))}
                  className="w-16 rounded-md border border-neutral-700 bg-neutral-800 p-1.5 text-center" />
                page{everyN === 1 ? '' : 's'} → {Math.ceil(totalPages / everyN)} files
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
