import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { X, ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import Toolbar from './components/Toolbar';
import { TOOLS } from './lib/tools';
import DocumentView from './components/DocumentView';
import PageThumbnails from './components/PageThumbnails';
import SidePanel from './components/SidePanel';
import Header from './components/Header';
import { filesToDocument } from './utils/imageFiles';
import SearchBar, { SearchHighlights } from './components/SearchBar';
import { Toasts } from './components/ui';
import { useToasts } from './hooks/useToasts';
import { useHistory } from './hooks/useHistory';
import { usePdfDocument } from './hooks/usePdfDocument';
import { usePageSizes } from './hooks/usePageSizes';
import { useTextIndex } from './hooks/useTextIndex';
import { useSearch } from './hooks/useSearch';
import { padRect } from './lib/textIndex';
import {
  rotatePages, deletePages, reorderPages, insertBlankPage, mergePDFs, getPDFInfo, getPageViewSizes,
  listFormFields, setFormFieldValue, downloadPDF, openPdfInNewTab, loadPDFForRendering, renderRedactedPage, extractNotes,
} from './utils/pdfUtils';
import { applyRedactions, hasRedactions } from './lib/redact';
import { NOTE_COLORS } from './lib/notes';
import { saveDocument, newRecordId } from './utils/storage';
import {
  emptyPages, newId, rotateAnnotations, deletePageAnnotations, reorderPageAnnotations,
  duplicatePageAnnotations, insertBlankPageAnnotations,
} from './lib/annotations';
import { exportPdf } from './lib/exportPdf';
import { rasterizeText } from './lib/rasterizeText';
import { measureText, loadImageElement } from './lib/fabricShapes';
import { pageNumberAnnotations, watermarkAnnotations } from './lib/stamps';
import { extractDocumentFonts } from './lib/pdfFonts';
import { isTyping } from './lib/keyboard';

const DEFAULT_SETTINGS = {
  text: { fontFamily: 'sans', fontSize: 14, color: '#111827', bold: false, italic: false, matchPdf: true },
  highlight: { color: '#fde047', snap: true },
  ink: { stroke: '#2563eb', strokeWidth: 2 },
  shape: { stroke: '#dc2626', strokeWidth: 2, fill: null },
  line: { stroke: '#dc2626', strokeWidth: 2 },
  note: { color: NOTE_COLORS[0], author: '' },
};

const AUTHOR_KEY = 'glyph.author';
const LEGACY_AUTHOR_KEY = 'pdfstudio.author';
const initialSettings = () => {
  let author = '';
  try { author = localStorage.getItem(AUTHOR_KEY) || localStorage.getItem(LEGACY_AUTHOR_KEY) || ''; } catch { /* storage blocked */ }
  return { ...DEFAULT_SETTINGS, note: { ...DEFAULT_SETTINGS.note, author } };
};


const baseName = name => name.replace(/\.pdf$/i, '');

// Load an image file as a data URL the exporter can embed (PNG or JPEG).
async function imageFileToDataUrl(file) {
  const src = await new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = reject;
    r.readAsDataURL(file);
  });
  if (/^data:image\/(png|jpe?g);/i.test(src)) return src;
  const img = await loadImageElement(src);
  const c = document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  c.getContext('2d').drawImage(img, 0, 0);
  return c.toDataURL('image/png');
}

// Dialogs load when first opened.
const SignatureModal = lazy(() => import('./components/SignatureModal'));
const MergeModal = lazy(() => import('./components/MergeModal'));
const SplitModal = lazy(() => import('./components/SplitModal'));
const StampModal = lazy(() => import('./components/StampModal'));
const ExportImagesModal = lazy(() => import('./components/ExportImagesModal'));

/**
 * The editor for one document. `session` says what to open: picked files
 * ({ files }) or a document saved in the browser ({ record }). `onClose`
 * returns to the start screen; `onOpenError` does too, with a message.
 */
export default function Editor({ session, onClose, onOpenError }) {
  const history = useHistory(null);
  const doc = history.present; // { bytes, pages } | null
  const docRef = useRef(doc);
  useLayoutEffect(() => { docRef.current = doc; }, [doc]);
  const hasDoc = doc != null;

  const [fileName, setFileName] = useState('');
  const [documentId, setDocumentId] = useState(null);
  const createdAtRef = useRef(null);

  const [pageIndex, setPageIndex] = useState(0); // the page in view
  const [activePage, setActivePage] = useState(0); // the page that owns the selection and keyboard
  const [scrollRequest, setScrollRequest] = useState(null);
  const [zoom, setZoomState] = useState(1);
  const [fitMode, setFitMode] = useState(true);
  const [tool, setTool] = useState('select');
  const [settings, setSettings] = useState(initialSettings);
  const [selectRequest, setSelectRequest] = useState(null);
  const [selection, setSelection] = useState({ page: 0, ids: [] });
  const selectedIds = selection.ids;
  const [modal, setModal] = useState(null);
  const [placement, setPlacement] = useState(null);
  const [busy, setBusy] = useState(null);
  const [saveState, setSaveState] = useState('saved');
  const [formFields, setFormFields] = useState([]);
  const [documentFonts, setDocumentFonts] = useState([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchFocus, setSearchFocus] = useState(0);
  const { toasts, notify, dismiss } = useToasts();

  const layers = useRef(new Map()); // page index -> annotation layer handle (mounted pages only)
  const viewportRef = useRef(null);
  const lastSavedRef = useRef(null);

  const { doc: pdfDoc, error: renderError } = usePdfDocument(doc?.bytes);
  const sizes = usePageSizes(pdfDoc);
  const textIndex = useTextIndex(pdfDoc);
  const pageCount = doc?.pages.length ?? 0;
  const page = Math.min(pageIndex, Math.max(0, pageCount - 1));
  const maxPageWidth = sizes?.length ? Math.max(...sizes.map(s => s.width)) : null;

  const registerLayer = useCallback((i, handle) => {
    if (handle) layers.current.set(i, handle); else layers.current.delete(i);
  }, []);
  const activeLayer = () => layers.current.get(selection.page) || layers.current.get(activePage);

  // Show a page: make it current and scroll it into view.
  const goToPage = useCallback((i, opts = {}) => {
    setPageIndex(i);
    setActivePage(i);
    setScrollRequest({ page: i, ...opts, at: Date.now() + Math.random() });
  }, []);

  // Scrolling changed the page in view. The keyboard follows it unless
  // something is selected on another page.
  const handleCurrentPageChange = useCallback(i => {
    setPageIndex(i);
    setActivePage(a => (selectedIdsRef.current.length ? a : i));
  }, []);
  const selectedIdsRef = useRef(selectedIds);
  useLayoutEffect(() => { selectedIdsRef.current = selectedIds; }, [selectedIds]);

  // ---- search ----------------------------------------------------------------
  const showMatch = useCallback(m => {
    const r = m.rects[0];
    goToPage(m.page, r ? { y: r.y, x: r.x, ifNeeded: true } : {});
  }, [goToPage]);
  const search = useSearch(pdfDoc, { onFirstMatch: showMatch });
  const goToMatch = i => {
    search.setCurrent(i);
    if (search.matches[i]) showMatch(search.matches[i]);
  };
  const openSearch = useCallback(() => { setSearchOpen(true); setSearchFocus(n => n + 1); }, []);

  const handleActivate = useCallback(i => { setActivePage(i); setPageIndex(i); setSelectRequest(null); }, []);

  // A layer reports its selection. Ignore an empty report from a page that
  // does not hold the selection (it is just clearing its own).
  const handleSelectionChange = useCallback((i, ids) => {
    setSelection(s => (ids.length || s.page === i ? { page: i, ids } : s));
  }, []);

  useEffect(() => { if (renderError) notify(`Could not display this PDF: ${renderError.message}`, 'error'); }, [renderError, notify]);
  const handleRenderError = useCallback(err => notify(err.message, 'error'), [notify]);

  // Test hooks for the browser tests (development builds only).
  useEffect(() => {
    if (import.meta.env.DEV) Object.assign(window, { __doc: doc, __zoom: zoom });
  }, [doc, zoom]);


  // ---- zoom --------------------------------------------------------------
  const setZoom = useCallback(z => { setFitMode(false); setZoomState(Math.min(4, Math.max(0.25, z))); }, []);
  const fitWidth = useCallback(() => setFitMode(true), []);

  useEffect(() => {
    if (!fitMode || !maxPageWidth || !viewportRef.current) return undefined;
    const el = viewportRef.current;
    const fit = () => setZoomState(Math.min(4, Math.max(0.25, (el.clientWidth - 64) / maxPageWidth)));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [fitMode, maxPageWidth, hasDoc]);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return undefined;
    const onWheel = e => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      setFitMode(false);
      setZoomState(z => Math.min(4, Math.max(0.25, z * Math.exp(-e.deltaY / 300))));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [hasDoc]);

  // ---- form fields and document fonts ---------------------------------------
  useEffect(() => {
    if (!doc?.bytes) { setFormFields([]); setDocumentFonts([]); return undefined; }
    let cancelled = false;
    listFormFields(doc.bytes).then(f => { if (!cancelled) setFormFields(f); }).catch(() => {});
    extractDocumentFonts(doc.bytes).then(f => { if (!cancelled) setDocumentFonts(f); }).catch(() => {});
    return () => { cancelled = true; };
  }, [doc?.bytes]);

  // ---- persistence (autosave to IndexedDB) ----------------------------------
  const persist = useCallback(async (state = docRef.current) => {
    if (!state || !documentId) return;
    await saveDocument({
      id: documentId,
      name: fileName,
      size: state.bytes.length,
      pageCount: state.pages.length,
      data: state.bytes,
      annotations: state.pages,
      createdAt: createdAtRef.current,
    });
    lastSavedRef.current = state;
  }, [documentId, fileName]);

  useEffect(() => {
    if (!doc || !documentId || doc === lastSavedRef.current) return undefined;
    setSaveState('saving');
    const t = setTimeout(() => {
      persist(doc).then(() => setSaveState('saved')).catch(err => {
        setSaveState('error');
        notify(`Could not save in the browser: ${err.message}`, 'error');
      });
    }, 700);
    return () => clearTimeout(t);
  }, [doc, documentId, persist, notify]);

  useEffect(() => {
    document.title = fileName ? `${fileName} — Glyph` : 'Glyph';
    return () => { document.title = 'Glyph'; };
  }, [fileName]);

  useEffect(() => { if (documentId) persist().catch(() => {}); }, [fileName]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const warn = e => {
      if (docRef.current && docRef.current !== lastSavedRef.current) { e.preventDefault(); e.returnValue = ''; }
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  // ---- opening and closing -------------------------------------------------
  const openState = (state, { id, name, createdAt }) => {
    history.reset(state);
    lastSavedRef.current = state;
    createdAtRef.current = createdAt;
    setDocumentId(id);
    setFileName(name);
    setPageIndex(0);
    setActivePage(0);
    setScrollRequest({ page: 0, at: Date.now() });
    setSelection({ page: 0, ids: [] });
    setTool('select');
    setFitMode(true);
    setSaveState('saved');
  };

  // Open one PDF, or combine several PDFs and images into one document.
  // Comments already in a PDF become editable notes.
  const openFiles = async files => {
    try {
      const { bytes, pages, pageCount } = await filesToDocument(files, newId);
      const first = files[0].name;
      const name = /\.pdf$/i.test(first) ? first : `${first.replace(/\.[^.]+$/, '')}.pdf`;
      const record = await saveDocument({
        id: newRecordId(), name, size: bytes.length, pageCount,
        data: bytes, annotations: pages,
      });
      openState({ bytes, pages }, record);
    } catch (err) {
      onOpenError(err.message || 'Could not open this file.');
    }
  };

  const openRecord = async record => {
    try {
      const bytes = record.data instanceof Uint8Array ? record.data : new Uint8Array(record.data);
      const info = await getPDFInfo(bytes);
      const pages = Array.isArray(record.annotations) && record.annotations.length === info.pageCount
        ? record.annotations
        : emptyPages(info.pageCount);
      openState({ bytes, pages }, record);
    } catch (err) {
      onOpenError(err.message || 'Could not open this document.');
    }
  };

  // Open what the session names, once.
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    if (session.files) openFiles(session.files);
    else if (session.record) openRecord(session.record);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const closeDocument = async () => {
    try { await persist(); } catch { /* still close */ }
    onClose();
  };

  // ---- edits -----------------------------------------------------------------
  const handleAnnotationsChange = useCallback((pageIdx, list, opts = {}) => {
    history.commit(d => ({ ...d, pages: d.pages.map((p, i) => (i === pageIdx ? list : p)) }), {
      coalesce: opts.coalesce ? `${pageIdx}:${opts.coalesce}` : undefined,
    });
  }, [history]);

  const addAnnotations = useCallback((perPage) => {
    history.commit(d => ({ ...d, pages: d.pages.map((p, i) => (perPage[i] ? [...p, ...[].concat(perPage[i])] : p)) }));
  }, [history]);

  // Turn every search match into annotations of one kind (one per line).
  const markAllMatches = (make, message) => {
    const perPage = {};
    for (const m of search.matches) {
      for (const r of m.rects) (perPage[m.page] ??= []).push({ id: newId(), ...make(padRect(r)) });
    }
    addAnnotations(perPage);
    notify(message(search.matches.length), 'success');
  };
  const redactAllMatches = () => {
    markAllMatches(r => ({ type: 'redact', ...r }), n => `Marked ${n} match${n === 1 ? '' : 'es'} for redaction. They are removed when you download.`);
  };
  const highlightAllMatches = () => markAllMatches(
    r => ({ type: 'highlight', ...r, color: settings.highlight.color, opacity: 0.4 }),
    n => `Highlighted ${n} match${n === 1 ? '' : 'es'}`,
  );

  const selectionPageAnns = doc?.pages[selection.page];
  const selected = useMemo(
    () => (selectionPageAnns || []).filter(a => selectedIds.includes(a.id)),
    [selectionPageAnns, selectedIds],
  );

  const updateSelected = useCallback(patch => {
    const ids = new Set(selectedIds);
    const target = selection.page;
    history.commit(d => ({
      ...d,
      pages: d.pages.map((p, i) => (i !== target ? p : p.map(a => {
        if (!ids.has(a.id)) return a;
        const next = { ...a, ...patch };
        return next.type === 'text' ? { ...next, ...measureText(next) } : next;
      }))),
    }), { coalesce: `props:${[...ids].join(',')}:${Object.keys(patch).join(',')}` });
  }, [history, selection.page, selectedIds]);

  const updateSettings = useCallback((group, patch) => {
    setSettings(s => ({ ...s, [group]: { ...s[group], ...patch } }));
    if (group === 'note' && 'author' in patch) {
      try { localStorage.setItem(AUTHOR_KEY, patch.author); } catch { /* storage blocked */ }
    }
  }, []);

  // ---- comments ------------------------------------------------------------
  const notes = useMemo(
    () => (doc?.pages || []).flatMap((list, i) => list.filter(a => a.type === 'note').map(a => ({ ...a, page: i }))),
    [doc?.pages],
  );
  const selectNote = useCallback((pageIdx, id) => {
    const note = docRef.current?.pages[pageIdx]?.find(a => a.id === id);
    goToPage(pageIdx, note ? { y: note.y, x: note.x, ifNeeded: true } : {});
    setSelectRequest({ page: pageIdx, ids: [id], at: Date.now() });
  }, [goToPage]);

  // Run a document-level operation (new bytes) with a busy indicator.
  const runOp = useCallback(async (label, fn) => {
    const current = docRef.current;
    if (!current || busy) return;
    setBusy(label);
    try {
      const next = await fn(current);
      if (next) history.commit(next);
    } catch (err) {
      console.error(err);
      notify(err.message || 'Something went wrong', 'error');
    } finally {
      setBusy(null);
    }
  }, [busy, history, notify]);

  const rotatePage = (i, delta) => runOp('Rotating…', async d => {
    const sizes = await getPageViewSizes(d.bytes);
    const bytes = await rotatePages(d.bytes, [{ pageIndex: i, rotation: delta }]);
    return { bytes, pages: d.pages.map((p, j) => (j === i ? rotateAnnotations(p, sizes[i], delta) : p)) };
  });

  const deletePage = i => {
    if (pageCount <= 1) { notify('A PDF needs at least one page.', 'error'); return; }
    runOp('Deleting page…', async d => {
      const bytes = await deletePages(d.bytes, [i]);
      goToPage(Math.max(0, Math.min(i, d.pages.length - 2)));
      return { bytes, pages: deletePageAnnotations(d.pages, [i]) };
    });
  };

  const duplicatePage = i => runOp('Duplicating…', async d => {
    const order = d.pages.flatMap((_, j) => (j === i ? [j, j] : [j]));
    const bytes = await reorderPages(d.bytes, order);
    goToPage(i + 1);
    return { bytes, pages: duplicatePageAnnotations(d.pages, i) };
  });

  const movePage = (from, to) => runOp('Reordering…', async d => {
    const order = d.pages.map((_, j) => j);
    const [moved] = order.splice(from, 1);
    order.splice(to, 0, moved);
    const bytes = await reorderPages(d.bytes, order);
    goToPage(to);
    return { bytes, pages: reorderPageAnnotations(d.pages, order) };
  });

  const insertPage = i => runOp('Inserting page…', async d => {
    const bytes = await insertBlankPage(d.bytes, i + 1);
    goToPage(i + 1);
    return { bytes, pages: insertBlankPageAnnotations(d.pages, i + 1) };
  });

  const mergeDocuments = items => runOp('Merging…', async d => {
    const parts = [];
    for (const it of items) {
      if (it.current) { parts.push({ bytes: d.bytes, pages: d.pages }); continue; }
      const { bytes, notes: found } = await extractNotes(it.bytes, newId);
      parts.push({ bytes, pages: found || emptyPages(it.pages) });
    }
    const bytes = await mergePDFs(parts.map(p => p.bytes));
    notify(`Merged ${items.length} files`, 'success');
    return { bytes, pages: parts.flatMap(p => p.pages) };
  });

  const setFormField = (name, value) => runOp('Updating form…', async d => {
    const bytes = await setFormFieldValue(d.bytes, name, value);
    return { ...d, bytes };
  });

  const applyStamp = async (kind, opts) => {
    setModal(null);
    try {
      const sizes = await getPageViewSizes(docRef.current.bytes);
      const anns = kind === 'numbers' ? pageNumberAnnotations(sizes, opts, measureText) : watermarkAnnotations(sizes, opts, measureText);
      addAnnotations(anns);
      notify(kind === 'numbers' ? 'Page numbers added. Select one to move or restyle it.' : 'Watermark added', 'success');
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  // ---- placing signatures and images ---------------------------------------
  const placeImage = useCallback(async (src, point, maxWidth, target) => {
    const pageSize = sizes?.[target];
    const img = await loadImageElement(src);
    const ratio = img.naturalHeight / img.naturalWidth;
    const width = Math.min(maxWidth, img.naturalWidth, pageSize ? pageSize.width * 0.8 : maxWidth);
    const height = width * ratio;
    let x = point.x - width / 2;
    let y = point.y - height / 2;
    if (pageSize) {
      x = Math.max(0, Math.min(x, pageSize.width - width));
      y = Math.max(0, Math.min(y, pageSize.height - height));
    }
    addAnnotations({ [target]: { id: newId(), type: 'image', x, y, width, height, src } });
  }, [addAnnotations, sizes]);

  const handlePlace = useCallback((kind, point, target) => {
    if (kind === 'signature') {
      setPlacement({ point, page: target });
      setModal('signature');
      return;
    }
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = async e => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        await placeImage(await imageFileToDataUrl(file), point, 240, target);
      } catch {
        notify('That image could not be read.', 'error');
      }
    };
    input.click();
  }, [placeImage, notify]);

  // ---- export ----------------------------------------------------------------
  // The document with every edit applied, as the downloaded file will be.
  // `onRedacted` hears which pages were flattened by redaction.
  const exportBytes = useCallback(async ({ onRedacted } = {}) => {
    layers.current.forEach(l => l.finishEditing());
    await new Promise(r => setTimeout(r, 0));
    const d = docRef.current;
    const out = await exportPdf(d.bytes, d.pages, { rasterizeText });
    if (!hasRedactions(d.pages)) return out;
    const rendered = await loadPDFForRendering(out);
    try {
      const result = await applyRedactions(out, d.pages, { renderPage: (i, rects) => renderRedactedPage(rendered, i, rects) });
      onRedacted?.(result.pages);
      return result.bytes;
    } finally {
      rendered.destroy();
    }
  }, []);

  const redactionNotice = pagesDone => {
    if (!pagesDone.length) return;
    const list = pagesDone.map(i => i + 1).join(', ');
    notify(`Redacted page${pagesDone.length === 1 ? '' : 's'} ${list}: content under the boxes is removed from the file.`, 'success');
  };

  const handleDownload = async () => {
    setBusy('Preparing download…');
    try {
      downloadPDF(await exportBytes({ onRedacted: redactionNotice }), `${baseName(fileName)}-edited.pdf`);
    } catch (err) {
      console.error(err);
      notify(`Export failed: ${err.message}`, 'error');
    } finally {
      setBusy(null);
    }
  };

  const handlePrint = async () => {
    try { openPdfInNewTab(await exportBytes()); } catch (err) { notify(`Export failed: ${err.message}`, 'error'); }
  };

  // ---- keyboard --------------------------------------------------------------
  useEffect(() => {
    if (!doc) return undefined;
    const onKey = e => {
      if (modal) return;
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      if (mod && key === 's') {
        e.preventDefault();
        persist().then(() => { setSaveState('saved'); notify('Saved in this browser', 'success'); });
        return;
      }
      if (mod && key === 'f') { e.preventDefault(); openSearch(); return; }
      if (isTyping(e)) return;
      if (mod && key === 'z') { e.preventDefault(); (e.shiftKey ? history.redo : history.undo)(); return; }
      if (mod && key === 'y') { e.preventDefault(); history.redo(); return; }
      if (mod && (key === '=' || key === '+')) { e.preventDefault(); setZoom(zoom * 1.2); return; }
      if (mod && key === '-') { e.preventDefault(); setZoom(zoom / 1.2); return; }
      if (mod && key === '0') { e.preventDefault(); fitWidth(); return; }
      if (mod || e.altKey) return;
      if (e.key === 'PageDown' || (e.key === 'ArrowRight' && !selectedIds.length)) { e.preventDefault(); goToPage(Math.min(pageCount - 1, page + 1)); return; }
      if (e.key === 'PageUp' || (e.key === 'ArrowLeft' && !selectedIds.length)) { e.preventDefault(); goToPage(Math.max(0, page - 1)); return; }
      if (e.key === 'Home') { e.preventDefault(); goToPage(0); return; }
      if (e.key === 'End') { e.preventDefault(); goToPage(pageCount - 1); return; }
      const t = TOOLS.find(x => x.key.toLowerCase() === key);
      if (t) setTool(t.id);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [doc, modal, history, zoom, setZoom, fitWidth, selectedIds.length, page, pageCount, goToPage, persist, notify, openSearch]);

  // ---- render ----------------------------------------------------------------
  return (
    <div className="flex h-screen flex-col overflow-hidden">
      <Header>
        {doc && (
          <>
            <div className="h-5 w-px bg-neutral-700" />
            <input value={fileName} onChange={e => setFileName(e.target.value)} aria-label="File name"
              className="w-64 min-w-0 truncate rounded bg-transparent px-1.5 py-0.5 text-sm text-neutral-300 hover:bg-neutral-800 focus:bg-neutral-800 focus:outline-none" />
            <button onClick={closeDocument} title="Close document" className="rounded p-1 hover:bg-neutral-800"><X size={14} className="text-neutral-400" /></button>
          </>
        )}
      </Header>

      {doc && (
        <Toolbar
          tool={tool} setTool={setTool} zoom={zoom} setZoom={setZoom} fitWidth={fitWidth}
          onUndo={history.undo} onRedo={history.redo} canUndo={history.canUndo} canRedo={history.canRedo}
          onRotate={delta => rotatePage(page, delta)} onDeletePage={() => deletePage(page)} onInsertPage={() => insertPage(page)}
          canDeletePage={pageCount > 1}
          onMerge={() => setModal('merge')} onSplit={() => setModal('split')}
          onPageNumbers={() => setModal('numbers')} onWatermark={() => setModal('watermark')} onExportImages={() => setModal('images')}
          onPrint={handlePrint} onDownload={handleDownload} saveState={saveState} busy={busy} onSearch={openSearch}
        />
      )}

      <main className="flex flex-1 overflow-hidden">
        {!doc ? (
          <OpeningScreen />
        ) : (
          <>
            <PageThumbnails pdfDoc={pdfDoc} pages={doc.pages} currentPage={page} setCurrentPage={goToPage}
              onRotatePage={rotatePage} onDeletePage={deletePage} onDuplicatePage={duplicatePage}
              onInsertPage={insertPage} onMovePage={movePage} />
            <div className="relative min-w-0 flex-1">
              <DocumentView
                scrollRef={viewportRef}
                pdfDoc={pdfDoc}
                pages={doc.pages}
                sizes={sizes}
                zoom={zoom}
                currentPage={page}
                onCurrentPageChange={handleCurrentPageChange}
                scrollRequest={scrollRequest}
                activePage={activePage}
                tool={tool}
                settings={settings}
                onActivate={handleActivate}
                onChange={handleAnnotationsChange}
                onPlace={handlePlace}
                onSelectionChange={handleSelectionChange}
                registerLayer={registerLayer}
                onError={handleRenderError}
                textPages={textIndex.pages}
                selectRequest={selectRequest}
                ensureText={textIndex.ensure}
                renderOverlay={searchOpen ? i => {
                  const hits = search.byPage.get(i);
                  return hits ? <SearchHighlights matches={hits} current={search.current} zoom={zoom} /> : null;
                } : undefined}
              />
              {searchOpen && (
                <SearchBar search={search} focusKey={searchFocus} pageCount={pageCount} onGo={goToMatch}
                  onClose={() => setSearchOpen(false)} onHighlightAll={highlightAllMatches} onRedactAll={redactAllMatches} />
              )}
              <div className="pointer-events-none absolute inset-x-0 bottom-4 z-10 flex justify-center">
                <div className="pointer-events-auto flex items-center gap-1 rounded-lg border border-neutral-800 bg-neutral-900/95 px-1 py-1 shadow-lg backdrop-blur">
                  <button onClick={() => goToPage(Math.max(0, page - 1))} disabled={page <= 0} aria-label="Previous page"
                    className="rounded p-1.5 hover:bg-neutral-800 disabled:opacity-30"><ChevronLeft size={16} /></button>
                  <span className="flex items-center gap-1 px-1 text-sm text-neutral-400">
                    Page
                    <input
                      key={page}
                      defaultValue={page + 1}
                      aria-label="Page number"
                      onKeyDown={e => {
                        if (e.key !== 'Enter') return;
                        const n = Number(e.currentTarget.value);
                        if (n >= 1 && n <= pageCount) goToPage(n - 1);
                        e.currentTarget.blur();
                      }}
                      className="w-9 rounded bg-neutral-800 py-0.5 text-center text-neutral-200"
                    />
                    of {pageCount}
                  </span>
                  <button onClick={() => goToPage(Math.min(pageCount - 1, page + 1))} disabled={page >= pageCount - 1} aria-label="Next page"
                    className="rounded p-1.5 hover:bg-neutral-800 disabled:opacity-30"><ChevronRight size={16} /></button>
                </div>
              </div>
            </div>
            <SidePanel
              tool={tool} settings={settings} onSettingsChange={updateSettings}
              selected={selected} onUpdateSelected={updateSelected}
              onDeleteSelected={() => activeLayer()?.deleteSelection()}
              onDuplicateSelected={() => activeLayer()?.duplicateSelection()}
              formFields={formFields} onSetField={setFormField}
              notes={notes} onSelectNote={selectNote}
              documentFonts={documentFonts}
            />
          </>
        )}
      </main>

      <Suspense fallback={null}>
      {modal === 'signature' && (
        <SignatureModal
          onClose={() => { setModal(null); setPlacement(null); }}
          onInsert={src => { setModal(null); placeImage(src, placement.point, 180, placement.page); setPlacement(null); }}
        />
      )}
      {modal === 'merge' && doc && (
        <MergeModal currentName={fileName} currentPages={pageCount} onClose={() => setModal(null)} onMerge={mergeDocuments} notify={notify} />
      )}
      {modal === 'split' && doc && (
        <SplitModal onClose={() => setModal(null)} getBytes={exportBytes} totalPages={pageCount} fileName={fileName} notify={notify} />
      )}
      {modal === 'images' && doc && (
        <ExportImagesModal onClose={() => setModal(null)} getBytes={exportBytes} totalPages={pageCount} currentPage={page}
          fileName={fileName} notify={notify} />
      )}
      {(modal === 'numbers' || modal === 'watermark') && (
        <StampModal kind={modal} onClose={() => setModal(null)} onApply={opts => applyStamp(modal, opts)} />
      )}
      </Suspense>
      <Toasts toasts={toasts} dismiss={dismiss} />
    </div>
  );
}

function OpeningScreen() {
  return (
    <div className="flex flex-1 items-center justify-center gap-2 text-neutral-400" role="status">
      <Loader2 size={20} className="animate-spin" />Opening…
    </div>
  );
}
