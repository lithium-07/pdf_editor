import { memo, useEffect, useRef } from 'react';
import { renderPageToCanvas } from '../utils/pdfUtils';
import AnnotationLayer from './AnnotationLayer';

/**
 * One page in the document view: the pdf.js rendering underneath and the
 * editable annotation layer on top, both sized to the page's view size × zoom.
 * Pages away from the viewport (`near` false) are a blank placeholder, so a
 * long document only keeps a few canvases alive.
 */
const PageView = memo(function PageView({
  pdfDoc, index, size, zoom, near, annotations, tool, settings, active, textSource, ensureText, selectRequest,
  onActivate, onChange, onPlace, onSelectionChange, registerLayer, onError, children,
}) {
  const canvasRef = useRef(null);

  useEffect(() => {
    if (!near || !pdfDoc || index >= pdfDoc.numPages || !canvasRef.current) return;
    renderPageToCanvas(pdfDoc, index + 1, canvasRef.current, zoom).catch(err => {
      if (err?.name !== 'RenderingCancelledException') onError?.(err);
    });
  }, [near, pdfDoc, index, zoom, onError]);

  // Highlights snap to text and the Text tool matches nearby PDF fonts, so
  // load this page's text while either tool is out.
  const wantsText = near && (
    (tool === 'highlight' && settings.highlight.snap !== false) ||
    (tool === 'text' && settings.text.matchPdf !== false)
  );
  useEffect(() => { if (wantsText) ensureText?.(index); }, [wantsText, ensureText, index]);

  const width = Math.round(size.width * zoom);
  const height = Math.round(size.height * zoom);

  return (
    <div className="relative shrink-0 bg-white shadow-[0_4px_24px_rgba(0,0,0,0.6)]" style={{ width, height }}
      data-testid="page" data-page-index={index}>
      {near ? (
        <>
          <canvas ref={canvasRef} className="absolute left-0 top-0" style={{ zIndex: 1 }} />
          <AnnotationLayer
            ref={handle => registerLayer(index, handle)}
            size={size}
            zoom={zoom}
            annotations={annotations}
            tool={tool}
            settings={settings}
            active={active}
            textSource={textSource}
            selectRequest={selectRequest}
            onActivate={() => onActivate(index)}
            onChange={(list, opts) => onChange(index, list, opts)}
            onPlace={(kind, point) => onPlace(kind, point, index)}
            onSelectionChange={ids => onSelectionChange(index, ids)}
          />
          {children}
        </>
      ) : (
        <div className="absolute inset-0 flex items-center justify-center text-sm text-neutral-300">{index + 1}</div>
      )}
    </div>
  );
});

export default PageView;
