import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef } from 'react';
import * as fabric from 'fabric';
import { newId, cloneAnnotation } from '../lib/annotations';
import { toFabric, fromFabric } from '../lib/fabricShapes';
import { rectsInBox, padRect, textStyleAt } from '../lib/textIndex';
import { NOTE_SIZE } from '../lib/notes';
import { isTyping } from '../lib/keyboard';

const DRAG_TOOLS = ['highlight', 'rect', 'ellipse', 'whiteout', 'redact'];
const STROKE_TOOLS = ['ink', 'line', 'arrow'];
const MIN_SIZE = 3;

// Shared across pages so copy on one page can be pasted on another.
let clipboard = [];


/**
 * The editable overlay for one page. Owns a Fabric canvas and keeps it in sync
 * with `annotations` (the page's annotation list). User edits come back
 * through `onChange(nextList, { coalesce })`.
 */
const AnnotationLayer = forwardRef(function AnnotationLayer(
  { size, zoom, annotations, tool, settings, active, textSource, selectRequest, onActivate, onChange, onPlace, onSelectionChange },
  ref,
) {
  const hostRef = useRef(null);
  const canvasRef = useRef(null);
  const objectsRef = useRef(new Map()); // annotation id -> fabric object
  const syncChain = useRef(Promise.resolve());
  const props = useRef({ annotations, tool, settings, active, textSource, onActivate, onChange, onPlace, onSelectionChange, zoom });
  useLayoutEffect(() => {
    props.current = { annotations, tool, settings, active, textSource, onActivate, onChange, onPlace, onSelectionChange, zoom };
  });

  // ---- canvas lifecycle --------------------------------------------------
  useEffect(() => {
    const host = hostRef.current;
    const el = document.createElement('canvas');
    host.appendChild(el);
    const canvas = new fabric.Canvas(el, {
      preserveObjectStacking: true,
      selectionColor: 'rgba(59,130,246,0.08)',
      selectionBorderColor: '#3b82f6',
      selectionLineWidth: 1,
      uniformScaling: false,
      targetFindTolerance: 6,
    });
    canvasRef.current = canvas;
    const objects = objectsRef.current;

    let drawing = null; // { type, start, points, preview }
    let erasing = false;

    const emit = (changed = [], opts = {}) => {
      for (const obj of changed) obj.ann = fromFabric(obj);
      const list = canvas.getObjects().filter(o => o.annId && !o.pending && !o.isPreview).map(o => o.ann);
      props.current.onChange(list, opts);
    };

    const removeObjects = objs => {
      for (const obj of objs) {
        canvas.remove(obj);
        objects.delete(obj.annId);
      }
      canvas.discardActiveObject();
      emit();
      canvas.requestRenderAll();
    };

    const addAnnotation = async (ann, { select = false } = {}) => {
      const obj = await toFabric(ann);
      if (!obj) return null;
      applyTool(obj, props.current.tool);
      objects.set(ann.id, obj);
      canvas.add(obj);
      if (select) canvas.setActiveObject(obj);
      return obj;
    };

    const pointFrom = opt => opt.scenePoint || canvas.getScenePoint(opt.e);

    const boxFrom = (a, b) => ({
      x: Math.min(a.x, b.x), y: Math.min(a.y, b.y),
      width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y),
    });

    const draftAnnotation = (type, start, end, points) => {
      const s = props.current.settings;
      if (type === 'highlight') return { type, ...boxFrom(start, end), color: s.highlight.color, opacity: 0.4 };
      if (type === 'whiteout') return { type, ...boxFrom(start, end), fill: '#ffffff' };
      if (type === 'redact') return { type, ...boxFrom(start, end) };
      if (type === 'rect' || type === 'ellipse') {
        return { type, ...boxFrom(start, end), stroke: s.shape.stroke, strokeWidth: s.shape.strokeWidth, fill: s.shape.fill };
      }
      if (type === 'ink') return { type, points, stroke: s.ink.stroke, strokeWidth: s.ink.strokeWidth, opacity: s.ink.opacity ?? 1 };
      return { type, points: [[start.x, start.y], [end.x, end.y]], stroke: s.line.stroke, strokeWidth: s.line.strokeWidth };
    };

    // The live preview while dragging. It is never part of the model: it has
    // no annId, and a preview that finishes building after the mouse is
    // released is thrown away instead of being left on the canvas.
    const updatePreview = async (end) => {
      const d = drawing;
      const ann = { id: 'preview', ...draftAnnotation(d.type, d.start, end, d.points) };
      if (STROKE_TOOLS.includes(ann.type) && ann.points.length < 2) return;
      const obj = await toFabric(ann);
      if (drawing !== d) return;
      obj.set({ selectable: false, evented: false });
      obj.annId = undefined;
      obj.isPreview = true;
      if (d.preview) canvas.remove(d.preview);
      d.preview = obj;
      canvas.add(obj);
      canvas.requestRenderAll();
    };

    const startText = async (p) => {
      const { settings, textSource } = props.current;
      const s = settings.text;
      const matched = s.matchPdf !== false && textSource ? textStyleAt(textSource, p) : null;
      const fontSize = matched?.fontSize ?? s.fontSize;
      const fontFamily = matched?.fontFamily ?? s.fontFamily;
      const fontFallback = matched ? matched.fontFallback : s.fontFallback;
      const bold = matched ? matched.bold : s.bold;
      const italic = matched ? matched.italic : s.italic;
      const ann = {
        id: newId(), type: 'text', x: p.x, y: p.y - fontSize * 0.6, width: 0, height: fontSize,
        text: '', fontSize, color: s.color, fontFamily, ...(fontFallback ? { fontFallback } : {}), bold, italic,
      };
      const obj = await addAnnotation(ann, { select: true });
      obj.pending = true; // not in the model until it has text
      obj.enterEditing();
      canvas.requestRenderAll();
    };

    // Every page has its own layer; the one last pressed owns the selection
    // and the keyboard.
    canvas.on('mouse:down:before', () => props.current.onActivate?.());

    canvas.on('mouse:down', async (opt) => {
      const { tool } = props.current;
      const p = pointFrom(opt);
      const target = opt.target;
      if (tool === 'select') return;
      if (tool === 'eraser') {
        if (target?.annId) removeObjects([target]);
        erasing = true;
        return;
      }
      if (tool === 'text') {
        if (target?.ann?.type === 'text') {
          canvas.setActiveObject(target);
          if (!target.isEditing) target.enterEditing();
          return;
        }
        if (canvas.getActiveObject()?.isEditing) return; // first click just ends editing
        await startText(p);
        return;
      }
      if (tool === 'note') {
        if (target?.ann?.type === 'note') return; // picked an existing note
        const s = props.current.settings.note;
        const ann = {
          id: newId(), type: 'note', x: p.x - NOTE_SIZE / 2, y: p.y - NOTE_SIZE / 2, width: NOTE_SIZE, height: NOTE_SIZE,
          text: '', color: s.color, author: s.author || '', date: Date.now(),
        };
        const obj = await addAnnotation(ann);
        emit();
        canvas.setActiveObject(obj);
        reportSelection();
        canvas.requestRenderAll();
        return;
      }
      if (tool === 'signature' || tool === 'image') {
        props.current.onPlace(tool, p);
        return;
      }
      if (DRAG_TOOLS.includes(tool) || STROKE_TOOLS.includes(tool)) {
        drawing = { type: tool, start: p, points: [[p.x, p.y]], preview: null };
      }
    });

    canvas.on('mouse:move', (opt) => {
      if (erasing && opt.target?.annId) removeObjects([opt.target]);
      if (!drawing) return;
      const p = pointFrom(opt);
      if (drawing.type === 'ink') {
        const [lx, ly] = drawing.points[drawing.points.length - 1];
        if (Math.hypot(p.x - lx, p.y - ly) < 1.5 / props.current.zoom) return;
        drawing.points.push([p.x, p.y]);
      }
      updatePreview(p);
    });

    canvas.on('mouse:up', async (opt) => {
      erasing = false;
      if (!drawing) return;
      const d = drawing;
      drawing = null;
      canvas.getObjects().filter(o => o.isPreview).forEach(o => canvas.remove(o));
      const end = pointFrom(opt);
      const ann = { id: newId(), ...draftAnnotation(d.type, d.start, end, d.points) };
      // A highlight dragged over text becomes one highlight per line, fitted
      // to the characters it covers. A thin drag along a line is enough.
      const { textSource, settings } = props.current;
      if (ann.type === 'highlight' && textSource && settings.highlight.snap !== false && ann.width >= MIN_SIZE) {
        const rects = rectsInBox(textSource, ann);
        if (rects.length) {
          for (const r of rects) await addAnnotation({ ...ann, id: newId(), ...padRect(r) });
          emit();
          canvas.requestRenderAll();
          return;
        }
      }
      const tooSmall = STROKE_TOOLS.includes(ann.type)
        ? (ann.type === 'ink' ? ann.points.length < 2 : Math.hypot(end.x - d.start.x, end.y - d.start.y) < MIN_SIZE)
        : ann.width < MIN_SIZE || ann.height < MIN_SIZE;
      if (tooSmall) { canvas.requestRenderAll(); return; }
      await addAnnotation(ann);
      emit();
      canvas.requestRenderAll();
    });

    canvas.on('object:modified', (opt) => {
      const t = opt.target;
      const changed = (t instanceof fabric.ActiveSelection ? t.getObjects() : [t]).filter(isLive);
      if (changed.length) emit(changed);
    });

    // Objects replaced by a model sync can still fire events (removing a text
    // box that is being edited ends its editing session). Ignore those.
    const isLive = obj => objects.get(obj.annId) === obj;

    canvas.on('text:changed', (opt) => {
      const obj = opt.target;
      if (!isLive(obj)) return;
      const wasPending = obj.pending;
      obj.pending = false;
      emit([obj], { coalesce: `text:${obj.annId}` });
      if (wasPending) reportSelection();
    });

    canvas.on('text:editing:exited', (opt) => {
      const obj = opt.target;
      if (!isLive(obj)) return;
      if (!obj.text.trim()) {
        const wasPending = obj.pending;
        canvas.remove(obj);
        objects.delete(obj.annId);
        if (!wasPending) emit([], { coalesce: `text:${obj.annId}` });
      } else {
        obj.pending = false;
        emit([obj], { coalesce: `text:${obj.annId}` });
      }
      canvas.requestRenderAll();
    });

    const reportSelection = () => {
      props.current.onSelectionChange(canvas.getActiveObjects().filter(o => !o.pending).map(o => o.annId));
    };
    canvas.on('selection:created', reportSelection);
    canvas.on('selection:updated', reportSelection);
    canvas.on('selection:cleared', reportSelection);

    // ---- keyboard ----------------------------------------------------------
    const duplicateSelection = async () => {
      const active = canvas.getActiveObjects();
      if (!active.length) return;
      await pasteAnnotations(active.map(o => o.ann));
    };

    const pasteAnnotations = async (anns) => {
      if (!anns.length) return;
      const clones = anns.map(a => cloneAnnotation(a, 12, 12));
      canvas.discardActiveObject();
      const objs = [];
      for (const c of clones) objs.push(await addAnnotation(c));
      emit();
      if (props.current.tool === 'select') {
        canvas.setActiveObject(objs.length === 1 ? objs[0] : new fabric.ActiveSelection(objs, { canvas }));
      }
      canvas.requestRenderAll();
      clipboard = clones;
    };

    const onKeyDown = (e) => {
      if (!props.current.active || isTyping(e)) return;
      const active = canvas.getActiveObjects();
      if (active.some(o => o.isEditing)) return;
      const mod = e.metaKey || e.ctrlKey;
      if ((e.key === 'Delete' || e.key === 'Backspace') && active.length) {
        e.preventDefault();
        removeObjects(active);
      } else if (e.key === 'Escape') {
        canvas.discardActiveObject();
        canvas.requestRenderAll();
      } else if (mod && e.key.toLowerCase() === 'd' && active.length) {
        e.preventDefault();
        duplicateSelection();
      } else if (mod && e.key.toLowerCase() === 'c' && active.length) {
        clipboard = active.map(o => o.ann);
      } else if (mod && e.key.toLowerCase() === 'x' && active.length) {
        clipboard = active.map(o => o.ann);
        removeObjects(active);
      } else if (mod && e.key.toLowerCase() === 'v' && clipboard.length) {
        e.preventDefault();
        pasteAnnotations(clipboard);
      } else if (e.key.startsWith('Arrow') && active.length) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        const target = canvas.getActiveObject();
        target.set({ left: target.left + dx, top: target.top + dy });
        target.setCoords();
        emit(active, { coalesce: 'nudge' });
        canvas.requestRenderAll();
      }
    };
    document.addEventListener('keydown', onKeyDown);

    canvas.api = {
      finishEditing: () => {
        const active = canvas.getActiveObject();
        if (active?.isEditing) active.exitEditing();
      },
      deleteSelection: () => { const a = canvas.getActiveObjects(); if (a.length) removeObjects(a); },
      duplicateSelection,
    };

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      objects.clear();
      canvasRef.current = null;
      canvas.dispose();
      while (host.firstChild) host.removeChild(host.firstChild);
    };
  }, []);

  useImperativeHandle(ref, () => ({
    finishEditing: () => canvasRef.current?.api.finishEditing(),
    deleteSelection: () => canvasRef.current?.api.deleteSelection(),
    duplicateSelection: () => canvasRef.current?.api.duplicateSelection(),
  }), []);

  // ---- size & zoom ---------------------------------------------------------
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !size.width) return;
    canvas.setDimensions({ width: Math.round(size.width * zoom), height: Math.round(size.height * zoom) });
    canvas.setZoom(zoom);
    canvas.requestRenderAll();
  }, [size.width, size.height, zoom]);

  // ---- model -> canvas -----------------------------------------------------
  useEffect(() => {
    syncChain.current = syncChain.current.then(async () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const list = props.current.annotations || [];
      const objects = objectsRef.current;
      const selected = new Set(canvas.getActiveObjects().map(o => o.annId));
      const wanted = new Set(list.map(a => a.id));
      let replaced = false;

      for (const [id, obj] of objects) {
        if (!wanted.has(id) && !obj.pending) {
          objects.delete(id); // first, so the removed object's events are ignored
          canvas.remove(obj);
          replaced = true;
        }
      }
      for (const ann of list) {
        const existing = objects.get(ann.id);
        if (existing && existing.ann === ann) continue;
        const obj = await toFabric(ann);
        if (!obj || canvasRef.current !== canvas) return;
        applyTool(obj, props.current.tool);
        objects.set(ann.id, obj); // before removal, so the old object's exit event is ignored
        if (existing) {
          if (existing.isEditing) existing.exitEditing();
          canvas.remove(existing);
        }
        canvas.add(obj);
        replaced = true;
      }
      list.forEach((ann, i) => canvas.moveObjectTo(objects.get(ann.id), i));

      if (replaced && selected.size) {
        const objs = [...selected].map(id => objects.get(id)).filter(Boolean);
        if (!objs.every(o => o.selectable)) { canvas.requestRenderAll(); return; }
        canvas.discardActiveObject();
        if (objs.length === 1) canvas.setActiveObject(objs[0]);
        else if (objs.length > 1) canvas.setActiveObject(new fabric.ActiveSelection(objs, { canvas }));
      }
      canvas.requestRenderAll();
    }).catch(err => console.error('Annotation sync failed', err));
  }, [annotations]);

  // ---- select on request (e.g. a comment picked in the side panel) ----------
  useEffect(() => {
    if (!selectRequest) return;
    syncChain.current = syncChain.current.then(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const objs = selectRequest.ids.map(id => objectsRef.current.get(id)).filter(Boolean);
      if (!objs.length) return;
      objs.forEach(o => { o.selectable = true; });
      canvas.discardActiveObject();
      canvas.setActiveObject(objs.length === 1 ? objs[0] : new fabric.ActiveSelection(objs, { canvas }));
      canvas.requestRenderAll();
      props.current.onSelectionChange(objs.map(o => o.annId));
    });
  }, [selectRequest]);

  // ---- another page took over ---------------------------------------------
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || active) return;
    const current = canvas.getActiveObject();
    if (current?.isEditing) current.exitEditing();
    if (current) {
      canvas.discardActiveObject();
      canvas.requestRenderAll();
    }
  }, [active]);

  // ---- tool ----------------------------------------------------------------
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const active = canvas.getActiveObject();
    if (active?.isEditing && tool !== 'text') active.exitEditing();
    if (tool !== 'select' && !(tool === 'text' && active?.ann?.type === 'text') && !(tool === 'note' && active?.ann?.type === 'note')) canvas.discardActiveObject();
    canvas.selection = tool === 'select';
    canvas.defaultCursor = tool === 'select' ? 'default' : tool === 'text' ? 'text' : 'crosshair';
    canvas.hoverCursor = tool === 'eraser' ? 'not-allowed' : 'move';
    canvas.forEachObject(o => applyTool(o, tool));
    canvas.requestRenderAll();
  }, [tool]);

  return <div ref={hostRef} className="absolute inset-0" style={{ zIndex: 2 }} />;
});

function applyTool(obj, tool) {
  const isText = obj.ann?.type === 'text';
  const isNote = obj.ann?.type === 'note';
  const interactive = tool === 'select' || (tool === 'text' && isText) || (tool === 'note' && isNote);
  obj.selectable = interactive;
  obj.evented = interactive || tool === 'eraser';
  obj.hoverCursor = tool === 'eraser' ? 'not-allowed' : tool === 'text' && isText ? 'text' : 'move';
}

export default AnnotationLayer;
