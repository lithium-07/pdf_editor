// Converts between annotation data (annotations.js) and Fabric objects.
// Every Fabric object uses centre origin (Fabric 7's default) and lives in the
// same view space as the annotations; the canvas zoom handles display scale.
import * as fabric from 'fabric';
import { bounds, POINT_TYPES } from './annotations';
import { arrowPath, polylinePath } from './exportPdf';
import { FONT_FAMILIES, LINE_HEIGHT } from './textLayout';
import { noteIconSrc, NOTE_SIZE } from './notes';

const imageCache = new Map();
export function loadImageElement(src) {
  if (!imageCache.has(src)) {
    imageCache.set(src, new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    }));
  }
  return imageCache.get(src);
}

const common = {
  originX: 'center',
  originY: 'center',
  strokeUniform: true,
  lockRotation: true,
  objectCaching: false,
  borderColor: '#3b82f6',
  cornerColor: '#ffffff',
  cornerStrokeColor: '#3b82f6',
  cornerSize: 9,
  transparentCorners: false,
  padding: 2,
};

function finish(obj, ann) {
  obj.annId = ann.id;
  obj.ann = ann;
  obj.setControlsVisibility({ mtr: false });
  if (ann.type === 'text') obj.setControlsVisibility({ mt: false, mb: false, ml: false, mr: false });
  return obj;
}

export function pathFor(ann) {
  return ann.type === 'arrow' ? arrowPath(ann.points, ann.strokeWidth) : polylinePath(ann.points);
}

export async function toFabric(ann) {
  const centre = { left: ann.x + (ann.width || 0) / 2, top: ann.y + (ann.height || 0) / 2 };
  switch (ann.type) {
    case 'text':
      // Text is anchored at its top-left: that is what the exporter's baseline
      // maths starts from, and it stays put while the text grows.
      return finish(new fabric.IText(ann.text ?? '', {
        ...common,
        originX: 'left',
        originY: 'top',
        left: ann.x,
        top: ann.y,
        fontSize: ann.fontSize,
        fill: ann.color,
        opacity: ann.opacity ?? 1,
        fontFamily: (FONT_FAMILIES[ann.fontFamily] || FONT_FAMILIES.sans).css,
        fontWeight: ann.bold ? 'bold' : 'normal',
        fontStyle: ann.italic ? 'italic' : 'normal',
        lineHeight: LINE_HEIGHT,
        padding: 4,
        cursorColor: ann.color,
        editingBorderColor: '#3b82f6',
      }), ann);
    case 'highlight':
      return finish(new fabric.Rect({
        ...common, ...centre, width: ann.width, height: ann.height,
        fill: ann.color, opacity: ann.opacity ?? 0.4, strokeWidth: 0,
        globalCompositeOperation: 'multiply',
      }), ann);
    case 'whiteout':
      return finish(new fabric.Rect({
        ...common, ...centre, width: ann.width, height: ann.height, fill: ann.fill || '#ffffff', strokeWidth: 0,
      }), ann);
    case 'redact':
      // Marked, not yet applied: dark enough to read as a redaction, light
      // enough to check what it covers. Export makes it solid and final.
      return finish(new fabric.Rect({
        ...common, ...centre, width: ann.width, height: ann.height,
        fill: 'rgba(0,0,0,0.55)', stroke: '#ef4444', strokeWidth: 1.5, strokeDashArray: [5, 3],
      }), ann);
    case 'rect':
      return finish(new fabric.Rect({
        ...common, ...centre, width: ann.width, height: ann.height,
        fill: ann.fill || 'transparent', stroke: ann.stroke, strokeWidth: ann.strokeWidth,
      }), ann);
    case 'ellipse':
      return finish(new fabric.Ellipse({
        ...common, ...centre, rx: ann.width / 2, ry: ann.height / 2,
        fill: ann.fill || 'transparent', stroke: ann.stroke, strokeWidth: ann.strokeWidth,
      }), ann);
    case 'ink':
    case 'line':
    case 'arrow': {
      const b = bounds(ann);
      const obj = new fabric.Path(pathFor(ann), {
        ...common,
        fill: '',
        stroke: ann.stroke,
        strokeWidth: ann.strokeWidth,
        opacity: ann.opacity ?? 1,
        strokeLineCap: 'round',
        strokeLineJoin: 'round',
        perPixelTargetFind: false,
      });
      // Path centres itself on its outline including arrow heads; pin the
      // annotation's own points to where they belong.
      obj.set({ left: obj.pathOffset.x, top: obj.pathOffset.y });
      obj.setCoords();
      obj.basePoints = ann.points;
      obj.baseBounds = b;
      return finish(obj, ann);
    }
    case 'note': {
      // A fixed-size icon: it can be moved, not resized.
      const el = await loadImageElement(noteIconSrc(ann.color));
      const obj = new fabric.FabricImage(el, {
        ...common, ...centre,
        scaleX: NOTE_SIZE / el.naturalWidth,
        scaleY: NOTE_SIZE / el.naturalHeight,
        lockScalingX: true,
        lockScalingY: true,
        hasControls: false,
        padding: 3,
      });
      return finish(obj, ann);
    }
    case 'image': {
      const el = await loadImageElement(ann.src);
      return finish(new fabric.FabricImage(el, {
        ...common, ...centre,
        scaleX: ann.width / el.naturalWidth,
        scaleY: ann.height / el.naturalHeight,
        opacity: ann.opacity ?? 1,
      }), ann);
    }
    default:
      return null;
  }
}

// Read an object's current geometry back into annotation data. Works for
// objects inside a multi-selection too, because it uses the absolute matrix.
export function fromFabric(obj) {
  const ann = obj.ann;
  const m = obj.calcTransformMatrix();
  if (POINT_TYPES.includes(ann.type)) {
    const off = obj.pathOffset;
    const points = obj.basePoints.map(([x, y]) => {
      const p = fabric.util.transformPoint(new fabric.Point(x - off.x, y - off.y), m);
      return [p.x, p.y];
    });
    return { ...ann, points };
  }
  const d = fabric.util.qrDecompose(m);
  if (ann.type === 'text') {
    const fontSize = obj.fontSize * d.scaleY;
    const width = obj.width * d.scaleX;
    const height = obj.height * d.scaleY;
    return { ...ann, text: obj.text, fontSize: Math.round(fontSize * 10) / 10, x: d.translateX - width / 2, y: d.translateY - height / 2, width, height };
  }
  const width = obj.width * d.scaleX;
  const height = obj.height * d.scaleY;
  return { ...ann, x: d.translateX - width / 2, y: d.translateY - height / 2, width, height };
}

// Fresh measurements for a text annotation (used for new text and when
// properties change the size).
export function measureText(ann) {
  const t = new fabric.IText(ann.text || ' ', {
    fontSize: ann.fontSize,
    fontFamily: (FONT_FAMILIES[ann.fontFamily] || FONT_FAMILIES.sans).css,
    fontWeight: ann.bold ? 'bold' : 'normal',
    fontStyle: ann.italic ? 'italic' : 'normal',
    lineHeight: LINE_HEIGHT,
  });
  return { width: t.width, height: t.height };
}
