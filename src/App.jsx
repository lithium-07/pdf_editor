import { useState, useEffect, useRef, useCallback } from 'react';
import Toolbar from './components/Toolbar';
import PDFViewer from './components/PDFViewer';
import PageThumbnails from './components/PageThumbnails';
import SignatureModal from './components/SignatureModal';
import MergeModal from './components/MergeModal';
import SplitModal from './components/SplitModal';
import ToolSettings from './components/ToolSettings';
import UploadArea from './components/UploadArea';
import { rotatePages, deletePages, reorderPages, compressPDF, downloadPDF, getPDFInfo } from './utils/pdfUtils';
import { saveDocument, getAllDocuments, deleteDocument, saveDraft, getDraftByDocumentId } from './utils/storage';
import { FileText, X } from 'lucide-react';

export default function App() {
  const [pdfBytes, setPdfBytes] = useState(null);
  const [fileName, setFileName] = useState('');
  const [documentId, setDocumentId] = useState(null);
  const [recentDocs, setRecentDocs] = useState([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [zoom, setZoom] = useState(1.2);
  const [activeTool, setActiveTool] = useState('select');
  const [toolSettings, setToolSettings] = useState({ fontSize: 16, color: '#000000' });
  const [showToolSettings, setShowToolSettings] = useState(false);
  const [annotations, setAnnotations] = useState({});
  const [history, setHistory] = useState([]);
  const [historyIdx, setHistoryIdx] = useState(-1);
  const [showSignature, setShowSignature] = useState(false);
  const [sigPosition, setSigPosition] = useState(null);
  const [showMerge, setShowMerge] = useState(false);
  const [showSplit, setShowSplit] = useState(false);
  const viewerRef = useRef(null);

  useEffect(() => { getAllDocuments().then(d => setRecentDocs(d.reverse())); }, []);

  const handleFileSelect = async (file) => {
    const buf = await file.arrayBuffer();
    const bytes = new Uint8Array(buf);
    const info = await getPDFInfo(bytes);
    setPdfBytes(bytes);
    setFileName(file.name);
    setTotalPages(info.pageCount);
    setCurrentPage(1);
    setAnnotations({});
    setHistory([]);
    setHistoryIdx(-1);
    const doc = await saveDocument({ name: file.name, size: file.size, pageCount: info.pageCount, data: bytes });
    setDocumentId(doc.id);
    getAllDocuments().then(d => setRecentDocs(d.reverse()));
  };

  const handleLoadRecent = async (doc) => {
    setPdfBytes(doc.data);
    setFileName(doc.name);
    setTotalPages(doc.pageCount);
    setCurrentPage(1);
    setDocumentId(doc.id);
    const draft = await getDraftByDocumentId(doc.id);
    setAnnotations(draft?.annotations || {});
    setHistory([]);
    setHistoryIdx(-1);
  };

  const handleDeleteRecent = async (id) => {
    await deleteDocument(id);
    getAllDocuments().then(d => setRecentDocs(d.reverse()));
  };

  const handleAnnotationAdd = useCallback((page, objects) => {
    setAnnotations(prev => {
      const next = { ...prev, [page]: objects };
      setHistory(h => [...h.slice(0, historyIdx + 1), next]);
      setHistoryIdx(i => i + 1);
      return next;
    });
  }, [historyIdx]);

  const undo = () => { if (historyIdx > 0) { setHistoryIdx(historyIdx - 1); setAnnotations(history[historyIdx - 1]); } };
  const redo = () => { if (historyIdx < history.length - 1) { setHistoryIdx(historyIdx + 1); setAnnotations(history[historyIdx + 1]); } };

  const handleAction = async (action) => {
    if (!pdfBytes) return;
    let newBytes;
    if (action === 'rotateLeft') newBytes = await rotatePages(pdfBytes, [{ pageIndex: currentPage - 1, rotation: -90 }]);
    else if (action === 'rotateRight') newBytes = await rotatePages(pdfBytes, [{ pageIndex: currentPage - 1, rotation: 90 }]);
    else if (action === 'deletePage') {
      if (totalPages <= 1) { alert('Cannot delete last page'); return; }
      newBytes = await deletePages(pdfBytes, [currentPage - 1]);
      if (currentPage > totalPages - 1) setCurrentPage(totalPages - 1);
    }
    if (newBytes) {
      setPdfBytes(newBytes);
      const info = await getPDFInfo(newBytes);
      setTotalPages(info.pageCount);
    }
  };

  const handleRotatePage = async (idx) => {
    const newBytes = await rotatePages(pdfBytes, [{ pageIndex: idx, rotation: 90 }]);
    setPdfBytes(newBytes);
  };

  const handleDeletePage = async (idx) => {
    if (totalPages <= 1) return;
    const newBytes = await deletePages(pdfBytes, [idx]);
    setPdfBytes(newBytes);
    const info = await getPDFInfo(newBytes);
    setTotalPages(info.pageCount);
    if (currentPage > info.pageCount) setCurrentPage(info.pageCount);
  };

  const handleDuplicatePage = async (idx) => {
    const order = [];
    for (let i = 0; i < totalPages; i++) { order.push(i); if (i === idx) order.push(i); }
    const newBytes = await reorderPages(pdfBytes, order);
    setPdfBytes(newBytes);
    const info = await getPDFInfo(newBytes);
    setTotalPages(info.pageCount);
  };

  const handleReorderPages = async (order) => {
    const newBytes = await reorderPages(pdfBytes, order);
    setPdfBytes(newBytes);
  };

  const handleSignatureRequest = (pos) => { setSigPosition(pos); setShowSignature(true); };
  const handleSignatureInsert = (data) => { viewerRef.current?.addSignature?.(data, sigPosition); setSigPosition(null); };

  const handleImageRequest = (pos) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = (e) => {
      const file = e.target.files[0];
      if (file) {
        const reader = new FileReader();
        reader.onload = (ev) => viewerRef.current?.addImage?.(ev.target.result, pos);
        reader.readAsDataURL(file);
      }
    };
    input.click();
  };

  const handleMergeComplete = async (bytes, name) => {
    setPdfBytes(bytes);
    setFileName(name);
    const info = await getPDFInfo(bytes);
    setTotalPages(info.pageCount);
    setCurrentPage(1);
    setAnnotations({});
    const doc = await saveDocument({ name, size: bytes.length, pageCount: info.pageCount, data: bytes });
    setDocumentId(doc.id);
    getAllDocuments().then(d => setRecentDocs(d.reverse()));
  };

  const handleSave = async () => {
    if (!documentId) return;
    await saveDraft({ documentId, annotations, currentPage });
    alert('Draft saved!');
  };

  const handleDownload = () => {
    if (!pdfBytes) return;
    downloadPDF(pdfBytes, fileName.replace('.pdf', '_edited.pdf'));
  };

  useEffect(() => {
    setShowToolSettings(['text', 'highlight', 'signature', 'image'].includes(activeTool));
  }, [activeTool]);

  return (
    <div className="h-screen flex flex-col overflow-hidden">
      <header className="flex items-center justify-between px-4 py-2 bg-neutral-900 border-b border-neutral-800">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 bg-white rounded flex items-center justify-center">
              <FileText size={16} className="text-black" />
            </div>
            <span className="font-semibold">PDF Studio</span>
          </div>
          {fileName && (
            <>
              <div className="w-px h-5 bg-neutral-700" />
              <span className="text-sm text-neutral-400 max-w-48 truncate">{fileName}</span>
              <button onClick={() => { setPdfBytes(null); setFileName(''); setDocumentId(null); setAnnotations({}); }}
                className="p-1 hover:bg-neutral-800 rounded"><X size={14} className="text-neutral-500" /></button>
            </>
          )}
        </div>
      </header>

      {pdfBytes && (
        <div className="relative">
          <Toolbar
            activeTool={activeTool} setActiveTool={setActiveTool} onAction={handleAction}
            zoom={zoom} setZoom={setZoom} onUndo={undo} onRedo={redo}
            canUndo={historyIdx > 0} canRedo={historyIdx < history.length - 1}
            onMerge={() => setShowMerge(true)} onSplit={() => setShowSplit(true)}
            onCompress={async () => { const c = await compressPDF(pdfBytes); setPdfBytes(c); alert('Compressed!'); }}
            onSave={handleSave} onDownload={handleDownload} hasDocument={!!pdfBytes}
          />
          {showToolSettings && (
            <div className="absolute left-4 z-50">
              <ToolSettings activeTool={activeTool} settings={toolSettings} onSettingsChange={setToolSettings} />
            </div>
          )}
        </div>
      )}

      <main className="flex-1 flex overflow-hidden">
        {!pdfBytes ? (
          <UploadArea onFileSelect={handleFileSelect} recentDocuments={recentDocs} onLoadRecent={handleLoadRecent} onDeleteRecent={handleDeleteRecent} />
        ) : (
          <>
            <PageThumbnails pdfBytes={pdfBytes} currentPage={currentPage} setCurrentPage={setCurrentPage} totalPages={totalPages}
              onRotatePage={handleRotatePage} onDeletePage={handleDeletePage} onDuplicatePage={handleDuplicatePage} onReorderPages={handleReorderPages} />
            <div ref={viewerRef} className="flex-1 flex">
              <PDFViewer pdfBytes={pdfBytes} currentPage={currentPage} setCurrentPage={setCurrentPage} totalPages={totalPages}
                setTotalPages={setTotalPages} zoom={zoom} activeTool={activeTool} onAnnotationAdd={handleAnnotationAdd}
                annotations={annotations} onSignatureRequest={handleSignatureRequest} onImageRequest={handleImageRequest} toolSettings={toolSettings} />
            </div>
          </>
        )}
      </main>

      <SignatureModal isOpen={showSignature} onClose={() => setShowSignature(false)} onInsert={handleSignatureInsert} />
      <MergeModal isOpen={showMerge} onClose={() => setShowMerge(false)} onMergeComplete={handleMergeComplete} />
      <SplitModal isOpen={showSplit} onClose={() => setShowSplit(false)} pdfBytes={pdfBytes} totalPages={totalPages} fileName={fileName} />
    </div>
  );
}
