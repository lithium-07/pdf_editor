import { useEffect, useRef } from 'react';
import { ChevronUp, ChevronDown, X, Loader2, Highlighter, CaseSensitive, EyeOff } from 'lucide-react';

export default function SearchBar({ search, focusKey, onGo, onClose, onHighlightAll, onRedactAll, pageCount }) {
  const inputRef = useRef(null);
  const { query, setQuery, caseSensitive, setCaseSensitive, matches, done, scanned, current } = search;

  useEffect(() => { inputRef.current?.focus(); inputRef.current?.select(); }, [focusKey]);

  const step = dir => {
    if (!matches.length) return;
    onGo((current + dir + matches.length) % matches.length);
  };

  const status = !query.trim() ? '' : !done ? `Searching ${scanned}/${pageCount}…` : matches.length ? `${current + 1} of ${matches.length}` : 'No matches';

  return (
    <div className="absolute right-4 top-3 z-20 w-[22rem] rounded-lg border border-neutral-800 bg-neutral-900/95 p-1.5 shadow-2xl backdrop-blur" role="search"
      onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); } }}>
      <div className="flex items-center gap-1">
        <input
          ref={inputRef}
          value={query}
          onChange={e => setQuery(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter') { e.preventDefault(); step(e.shiftKey ? -1 : 1); }
          }}
          placeholder="Search in document"
          aria-label="Search in document"
          className="min-w-0 flex-1 rounded-md bg-neutral-800 px-2.5 py-1.5 text-sm placeholder:text-neutral-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
        />
        <button onClick={() => setCaseSensitive(!caseSensitive)} aria-pressed={caseSensitive} title="Match case"
          className={`rounded p-1.5 ${caseSensitive ? 'bg-neutral-600 text-white' : 'text-neutral-400 hover:bg-neutral-800'}`}><CaseSensitive size={16} /></button>
        <button onClick={() => step(-1)} disabled={!matches.length} aria-label="Previous match" title="Previous (⇧Enter)"
          className="rounded p-1.5 text-neutral-300 hover:bg-neutral-800 disabled:opacity-30"><ChevronUp size={16} /></button>
        <button onClick={() => step(1)} disabled={!matches.length} aria-label="Next match" title="Next (Enter)"
          className="rounded p-1.5 text-neutral-300 hover:bg-neutral-800 disabled:opacity-30"><ChevronDown size={16} /></button>
        <button onClick={onClose} aria-label="Close search" className="rounded p-1.5 text-neutral-400 hover:bg-neutral-800"><X size={16} /></button>
      </div>
      {query.trim() && (
        <div className="mt-1.5 flex items-center justify-between gap-2 px-1 text-xs text-neutral-400">
          <span className="flex items-center gap-1" aria-live="polite" data-testid="search-status">
            {!done && <Loader2 size={12} className="animate-spin" />}{status}
          </span>
          {done && matches.length > 0 && (
            <span className="flex gap-1">
              <button onClick={onHighlightAll} className="flex items-center gap-1 rounded px-1.5 py-1 hover:bg-neutral-800 hover:text-neutral-200"><Highlighter size={12} />Highlight all</button>
              {onRedactAll && <button onClick={onRedactAll} className="flex items-center gap-1 rounded px-1.5 py-1 hover:bg-neutral-800 hover:text-neutral-200"><EyeOff size={12} />Redact all</button>}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

// Match boxes drawn over a page.
export function SearchHighlights({ matches, current, zoom }) {
  return (
    <div className="pointer-events-none absolute inset-0" style={{ zIndex: 3 }}>
      {matches.flatMap(m => m.rects.map((r, j) => (
        <div key={`${m.index}-${j}`} data-match={m.index === current ? 'current' : 'other'}
          className={`absolute rounded-[2px] ${m.index === current ? 'bg-orange-500/45 ring-2 ring-orange-500' : 'bg-yellow-300/45'}`}
          style={{ left: r.x * zoom - 1, top: r.y * zoom - 1, width: r.width * zoom + 2, height: r.height * zoom + 2, mixBlendMode: 'multiply' }} />
      )))}
    </div>
  );
}
