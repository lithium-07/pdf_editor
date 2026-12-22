import { pathFor } from '../lib/fabricShapes';
import { FONT_FAMILIES, baselineOffset, textLines } from '../lib/textLayout';
import { noteIconSrc, NOTE_SIZE } from '../lib/notes';

// A light, read-only rendering of a page's annotations, used on thumbnails.
export default function AnnotationSvg({ annotations, width, height }) {
  if (!annotations?.length) return null;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="pointer-events-none absolute inset-0 h-full w-full">
      {annotations.map(a => {
        switch (a.type) {
          case 'highlight':
            return <rect key={a.id} x={a.x} y={a.y} width={a.width} height={a.height} fill={a.color} opacity={a.opacity ?? 0.4} style={{ mixBlendMode: 'multiply' }} />;
          case 'whiteout':
            return <rect key={a.id} x={a.x} y={a.y} width={a.width} height={a.height} fill={a.fill || '#fff'} />;
          case 'note':
            return <image key={a.id} href={noteIconSrc(a.color)} x={a.x} y={a.y} width={NOTE_SIZE} height={NOTE_SIZE} />;
          case 'redact':
            return <rect key={a.id} x={a.x} y={a.y} width={a.width} height={a.height} fill="#000" />;
          case 'rect':
            return <rect key={a.id} x={a.x} y={a.y} width={a.width} height={a.height} fill={a.fill || 'none'} stroke={a.stroke} strokeWidth={a.strokeWidth} />;
          case 'ellipse':
            return <ellipse key={a.id} cx={a.x + a.width / 2} cy={a.y + a.height / 2} rx={a.width / 2} ry={a.height / 2} fill={a.fill || 'none'} stroke={a.stroke} strokeWidth={a.strokeWidth} />;
          case 'ink':
          case 'line':
          case 'arrow':
            return <path key={a.id} d={pathFor(a)} fill="none" stroke={a.stroke} strokeWidth={a.strokeWidth} strokeLinecap="round" strokeLinejoin="round" opacity={a.opacity ?? 1} />;
          case 'image':
            return <image key={a.id} href={a.src} x={a.x} y={a.y} width={a.width} height={a.height} preserveAspectRatio="none" opacity={a.opacity ?? 1} />;
          case 'text':
            return (
              <text key={a.id} fill={a.color} opacity={a.opacity ?? 1} fontSize={a.fontSize}
                fontFamily={(FONT_FAMILIES[a.fontFamily] || FONT_FAMILIES.sans).css}
                fontWeight={a.bold ? 'bold' : 'normal'} fontStyle={a.italic ? 'italic' : 'normal'}>
                {textLines(a.text).map((line, i) => <tspan key={i} x={a.x} y={a.y + baselineOffset(a.fontSize, i)}>{line}</tspan>)}
              </text>
            );
          default:
            return null;
        }
      })}
    </svg>
  );
}
