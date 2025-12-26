import { useEffect, useRef, useState, useCallback } from 'react';
import * as fabric from 'fabric';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { loadPDFForRendering, renderPageToCanvas } from '../utils/pdfUtils';

export default function PDFViewer({
  pdfBytes, currentPage, setCurrentPage, totalPages, setTotalPages,
  zoom, activeTool, onAnnotationAdd, annotations,
  onSignatureRequest, onImageRequest, toolSettings
}) {
  const containerRef = useRef(null);
  const fabricCanvasRef = useRef(null);
  const pdfCanvasRef = useRef(null);
  const wrapperRef = useRef(null);
  const [pdfDoc, setPdfDoc] = useState(null);
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });
  const [isDrawing, setIsDrawing] = useState(false);
  const [drawStart, setDrawStart] = useState(null);

  // Load PDF
  useEffect(() => {
    if (!pdfBytes) return;
    const load = async () => {
      try {
        const doc = await loadPDFForRendering(pdfBytes);
        setPdfDoc(doc);
        setTotalPages(doc.numPages);
      } catch (err) {
        console.error('Error loading PDF:', err);
      }
    };
    load();
  }, [pdfBytes, setTotalPages]);

  // Render page to canvas
  useEffect(() => {
    if (!pdfDoc || !pdfCanvasRef.current) return;
    const render = async () => {
      try {
        const dims = await renderPageToCanvas(pdfDoc, currentPage, pdfCanvasRef.current, zoom);
        setDimensions(dims);
      } catch (err) {
        console.error('Error rendering page:', err);
      }
    };
    render();
  }, [pdfDoc, currentPage, zoom]);

  // Setup fabric canvas for annotations
  useEffect(() => {
    if (!dimensions.width || !dimensions.height) return;
    
    // Dispose existing
    if (fabricCanvasRef.current) {
      fabricCanvasRef.current.dispose();
      fabricCanvasRef.current = null;
    }

    // Get the fabric canvas element
    const fabricEl = document.getElementById('fabric-canvas');
    if (!fabricEl) return;

    // Set canvas size
    fabricEl.width = dimensions.width;
    fabricEl.height = dimensions.height;

    const canvas = new fabric.Canvas('fabric-canvas', {
      width: dimensions.width,
      height: dimensions.height,
      selection: activeTool === 'select',
      backgroundColor: 'transparent',
    });
    
    fabricCanvasRef.current = canvas;

    // Load annotations for this page
    const pageAnns = annotations[currentPage] || [];
    if (pageAnns.length > 0) {
      fabric.util.enlivenObjects(pageAnns).then(objects => {
        objects.forEach(obj => {
          obj.selectable = activeTool === 'select' || activeTool === 'erase';
          canvas.add(obj);
        });
        canvas.renderAll();
      }).catch(err => console.error('Error loading annotations:', err));
    }

    return () => {
      if (fabricCanvasRef.current) {
        fabricCanvasRef.current.dispose();
        fabricCanvasRef.current = null;
      }
    };
  }, [dimensions, currentPage, activeTool]);

  // Update canvas settings when tool changes
  useEffect(() => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;

    canvas.selection = activeTool === 'select';
    canvas.forEachObject(obj => {
      obj.selectable = activeTool === 'select' || activeTool === 'erase';
      obj.evented = activeTool === 'select' || activeTool === 'erase';
    });
    canvas.renderAll();
  }, [activeTool]);

  // Handle mouse events
  useEffect(() => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;

    const saveAnns = () => {
      const objects = canvas.getObjects().map(obj => obj.toJSON());
      onAnnotationAdd(currentPage, objects);
    };

    const onMouseDown = (e) => {
      if (activeTool === 'select' || activeTool === 'erase') return;
      const pointer = canvas.getPointer(e.e);

      if (activeTool === 'text') {
        const text = new fabric.IText('Text', {
          left: pointer.x,
          top: pointer.y,
          fontSize: toolSettings?.fontSize || 16,
          fill: toolSettings?.color || '#000000',
          fontFamily: 'Arial'
        });
        canvas.add(text);
        canvas.setActiveObject(text);
        text.enterEditing();
        saveAnns();
      } else if (activeTool === 'signature') {
        onSignatureRequest(pointer);
      } else if (activeTool === 'image') {
        onImageRequest(pointer);
      } else if (activeTool === 'highlight') {
        setIsDrawing(true);
        setDrawStart(pointer);
      }
    };

    const onMouseMove = (e) => {
      if (!isDrawing || !drawStart || activeTool !== 'highlight') return;
      const pointer = canvas.getPointer(e.e);
      
      // Remove temp shape
      const temp = canvas.getObjects().find(o => o.isTemp);
      if (temp) canvas.remove(temp);

      const rect = new fabric.Rect({
        left: Math.min(drawStart.x, pointer.x),
        top: Math.min(drawStart.y, pointer.y),
        width: Math.abs(pointer.x - drawStart.x),
        height: Math.abs(pointer.y - drawStart.y),
        fill: toolSettings?.color || 'rgba(255, 255, 0, 0.3)',
        selectable: false,
        evented: false,
        isTemp: true
      });
      canvas.add(rect);
      canvas.renderAll();
    };

    const onMouseUp = () => {
      if (!isDrawing) return;
      const temp = canvas.getObjects().find(o => o.isTemp);
      if (temp) {
        temp.isTemp = false;
        canvas.renderAll();
        saveAnns();
      }
      setIsDrawing(false);
      setDrawStart(null);
    };

    const onKeyDown = (e) => {
      if (activeTool === 'erase' && (e.key === 'Delete' || e.key === 'Backspace')) {
        const active = canvas.getActiveObjects();
        active.forEach(obj => canvas.remove(obj));
        canvas.discardActiveObject();
        canvas.renderAll();
        saveAnns();
      }
    };

    canvas.on('mouse:down', onMouseDown);
    canvas.on('mouse:move', onMouseMove);
    canvas.on('mouse:up', onMouseUp);
    document.addEventListener('keydown', onKeyDown);

    return () => {
      canvas.off('mouse:down', onMouseDown);
      canvas.off('mouse:move', onMouseMove);
      canvas.off('mouse:up', onMouseUp);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [activeTool, isDrawing, drawStart, toolSettings, currentPage, onAnnotationAdd, onSignatureRequest, onImageRequest]);

  // Methods for adding signature/image
  const addSignature = useCallback(async (imageData, position) => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;
    try {
      const img = await fabric.FabricImage.fromURL(imageData);
      const scale = Math.min(150 / img.width, 60 / img.height);
      img.scale(scale);
      img.set({ left: position.x, top: position.y, selectable: true });
      canvas.add(img);
      canvas.renderAll();
    } catch (err) {
      console.error('Error adding signature:', err);
    }
  }, []);

  const addImage = useCallback(async (imageData, position) => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;
    try {
      const img = await fabric.FabricImage.fromURL(imageData);
      const scale = Math.min(200 / img.width, 200 / img.height, 1);
      img.scale(scale);
      img.set({ left: position.x, top: position.y, selectable: true });
      canvas.add(img);
      canvas.setActiveObject(img);
      canvas.renderAll();
    } catch (err) {
      console.error('Error adding image:', err);
    }
  }, []);

  // Expose methods to parent
  useEffect(() => {
    if (containerRef.current) {
      containerRef.current.addSignature = addSignature;
      containerRef.current.addImage = addImage;
    }
  }, [addSignature, addImage]);

  if (!pdfBytes) {
    return <div className="flex-1 flex items-center justify-center text-neutral-500">Upload a PDF</div>;
  }

  return (
    <div ref={containerRef} className="flex-1 flex flex-col items-center overflow-auto p-6" style={{ backgroundColor: '#1a1a1a' }}>
      {/* Page navigation */}
      <div className="flex items-center gap-3 mb-4">
        <button 
          onClick={() => currentPage > 1 && setCurrentPage(currentPage - 1)} 
          disabled={currentPage <= 1}
          className="p-2 rounded bg-neutral-800 hover:bg-neutral-700 disabled:opacity-30 disabled:cursor-not-allowed"
        >
          <ChevronLeft size={18} />
        </button>
        <span className="text-sm text-neutral-400 min-w-[80px] text-center">
          Page {currentPage} of {totalPages}
        </span>
        <button 
          onClick={() => currentPage < totalPages && setCurrentPage(currentPage + 1)} 
          disabled={currentPage >= totalPages}
          className="p-2 rounded bg-neutral-800 hover:bg-neutral-700 disabled:opacity-30 disabled:cursor-not-allowed"
        >
          <ChevronRight size={18} />
        </button>
      </div>

      {/* PDF + Annotation canvas container */}
      <div 
        ref={wrapperRef}
        style={{ 
          position: 'relative',
          width: dimensions.width || 600,
          height: dimensions.height || 800,
          boxShadow: '0 4px 20px rgba(0,0,0,0.5)',
        }}
      >
        {/* PDF canvas - renders the actual PDF */}
        <canvas
          ref={pdfCanvasRef}
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            zIndex: 1,
          }}
        />
        
        {/* Fabric canvas - for annotations (transparent overlay) */}
        <canvas
          id="fabric-canvas"
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            zIndex: 2,
            cursor: activeTool === 'select' ? 'default' : 'crosshair',
          }}
        />
      </div>
    </div>
  );
}
