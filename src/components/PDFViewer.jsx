import { forwardRef, useEffect, useRef, useState } from 'react';
import { renderPageToCanvas } from '../utils/pdfUtils';
import AnnotationLayer from './AnnotationLayer';

/**
 * One page: the pdf.js rendering underneath and the editable annotation layer
 * on top, both sized to the page's view size × zoom.
 */
const PDFViewer = forwardRef(function PDFViewer(
  { pdfDoc, pageIndex, zoom, annotations, tool, settings, onChange, onPlace, onSelectionChange, onSize, onError },
  layerRef,
) {
  const canvasRef = useRef(null);
  const [size, setSize] = useState(null);

  useEffect(() => {
    if (!pdfDoc || pageIndex >= pdfDoc.numPages) return undefined;
    let cancelled = false;
    pdfDoc.getPage(pageIndex + 1).then(page => {
      if (cancelled) return;
      const vp = page.getViewport({ scale: 1 });
      const next = { width: vp.width, height: vp.height };
      setSize(prev => (prev && prev.width === next.width && prev.height === next.height ? prev : next));
    }).catch(err => !cancelled && onError?.(err));
    return () => { cancelled = true; };
  }, [pdfDoc, pageIndex, onError]);

  useEffect(() => { if (size) onSize?.(size); }, [size, onSize]);

  useEffect(() => {
    if (!pdfDoc || !canvasRef.current || pageIndex >= pdfDoc.numPages) return;
    renderPageToCanvas(pdfDoc, pageIndex + 1, canvasRef.current, zoom).catch(err => {
      if (err?.name !== 'RenderingCancelledException') onError?.(err);
    });
  }, [pdfDoc, pageIndex, zoom, onError]);

  const width = size ? Math.round(size.width * zoom) : 0;
  const height = size ? Math.round(size.height * zoom) : 0;

  return (
    <div className="relative shrink-0 bg-white shadow-[0_4px_24px_rgba(0,0,0,0.6)]" style={{ width, height }} data-testid="page">
      <canvas ref={canvasRef} className="absolute left-0 top-0" style={{ zIndex: 1 }} />
      {size && (
        <AnnotationLayer
          key={pageIndex}
          ref={layerRef}
          size={size}
          zoom={zoom}
          annotations={annotations}
          tool={tool}
          settings={settings}
          onChange={onChange}
          onPlace={onPlace}
          onSelectionChange={onSelectionChange}
        />
      )}
    </div>
  );
});

export default PDFViewer;
