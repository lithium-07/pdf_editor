import {
  MousePointer2, Type, Highlighter, Pencil, Square, Circle, Minus, MoveUpRight, RectangleHorizontal, PenTool, Image, Eraser, EyeOff, StickyNote,
} from 'lucide-react';

// Annotation tools, in toolbar order, with their single-key shortcuts.
export const TOOLS = [
  { id: 'select', icon: MousePointer2, label: 'Select', key: 'V' },
  { id: 'text', icon: Type, label: 'Text', key: 'T' },
  { id: 'note', icon: StickyNote, label: 'Note', key: 'N' },
  { id: 'highlight', icon: Highlighter, label: 'Highlight', key: 'H' },
  { id: 'ink', icon: Pencil, label: 'Draw', key: 'P' },
  { id: 'rect', icon: Square, label: 'Rectangle', key: 'R' },
  { id: 'ellipse', icon: Circle, label: 'Ellipse', key: 'O' },
  { id: 'line', icon: Minus, label: 'Line', key: 'L' },
  { id: 'arrow', icon: MoveUpRight, label: 'Arrow', key: 'A' },
  { id: 'whiteout', icon: RectangleHorizontal, label: 'Whiteout', key: 'W' },
  { id: 'redact', icon: EyeOff, label: 'Redact', key: 'X' },
  { id: 'signature', icon: PenTool, label: 'Signature', key: 'S' },
  { id: 'image', icon: Image, label: 'Image', key: 'I' },
  { id: 'eraser', icon: Eraser, label: 'Eraser', key: 'E' },
];
