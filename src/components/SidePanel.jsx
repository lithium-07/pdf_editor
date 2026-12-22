import { useState } from 'react';
import { Bold, Italic, Copy, Trash2, Info, ListChecks, SlidersHorizontal } from 'lucide-react';
import { ColorPicker, Slider, Segmented, Button } from './ui';
import { HIGHLIGHTS } from '../lib/colors';
import { FONT_FAMILIES } from '../lib/textLayout';
import { TOOLS } from '../lib/tools';

const TYPE_LABELS = {
  text: 'Text', highlight: 'Highlight', rect: 'Rectangle', ellipse: 'Ellipse', whiteout: 'Whiteout', redact: 'Redaction',
  ink: 'Drawing', line: 'Line', arrow: 'Arrow', image: 'Image',
};

// Which settings group a tool or annotation type edits.
const GROUP = {
  text: 'text', highlight: 'highlight', ink: 'ink', rect: 'shape', ellipse: 'shape', line: 'line', arrow: 'line',
};

function TextControls({ value, onChange }) {
  return (
    <div className="space-y-4">
      <Segmented value={value.fontFamily || 'sans'} onChange={fontFamily => onChange({ fontFamily })}
        options={Object.entries(FONT_FAMILIES).map(([k, f]) => ({ value: k, label: f.label }))} />
      <Slider label="Size" value={value.fontSize} min={6} max={96} unit="pt" onChange={fontSize => onChange({ fontSize })} />
      <div className="flex gap-1">
        <button title="Bold" aria-pressed={!!value.bold} onClick={() => onChange({ bold: !value.bold })}
          className={`rounded-md p-2 ${value.bold ? 'bg-neutral-600' : 'bg-neutral-800 hover:bg-neutral-700'}`}><Bold size={15} /></button>
        <button title="Italic" aria-pressed={!!value.italic} onClick={() => onChange({ italic: !value.italic })}
          className={`rounded-md p-2 ${value.italic ? 'bg-neutral-600' : 'bg-neutral-800 hover:bg-neutral-700'}`}><Italic size={15} /></button>
      </div>
      <ColorPicker label="Colour" value={value.color} onChange={color => onChange({ color })} />
    </div>
  );
}

function StrokeControls({ value, onChange, fill }) {
  return (
    <div className="space-y-4">
      <ColorPicker label="Stroke" value={value.stroke} onChange={stroke => onChange({ stroke })} />
      <Slider label="Thickness" value={value.strokeWidth} min={1} max={20} unit="pt" onChange={strokeWidth => onChange({ strokeWidth })} />
      {fill && <ColorPicker label="Fill" allowNone value={value.fill ?? null} onChange={f => onChange({ fill: f })} />}
    </div>
  );
}

function Controls({ group, value, onChange }) {
  if (group === 'text') return <TextControls value={value} onChange={onChange} />;
  if (group === 'highlight') return <ColorPicker label="Colour" colors={HIGHLIGHTS} value={value.color} onChange={color => onChange({ color })} />;
  if (group === 'ink') return <StrokeControls value={value} onChange={onChange} />;
  if (group === 'line') return <StrokeControls value={value} onChange={onChange} />;
  if (group === 'shape') return <StrokeControls value={value} onChange={onChange} fill />;
  return null;
}

const HINTS = {
  select: 'Click an item to select it. Drag to move, use the handles to resize. Shift-click or drag a box to select several.',
  text: 'Click anywhere on the page to type. Click existing text to edit it.',
  highlight: 'Drag across the text you want to highlight. Use search (⌘F) to highlight every occurrence of a phrase.',
  ink: 'Draw freehand on the page.',
  rect: 'Drag to draw a rectangle.',
  ellipse: 'Drag to draw an ellipse.',
  line: 'Drag to draw a line.',
  arrow: 'Drag from the tail to the point of the arrow.',
  whiteout: 'Drag to cover part of the page with white. This only hides content visually: the original text is still in the file. Use Redact for sensitive information.',
  redact: 'Drag over anything that must not be in the file. On download, every page with a redaction is flattened to an image and the content under the boxes is permanently removed, along with that page\'s form fields and comments. Text elsewhere on those pages can no longer be selected or searched. Use search (⌘F) to redact every occurrence of a phrase.',
  signature: 'Click where the signature should go.',
  image: 'Click where the image should go.',
  eraser: 'Click or drag over items to delete them.',
};

const SHORTCUTS = [
  ['⌘Z / ⇧⌘Z', 'Undo / redo'],
  ['⌘C ⌘V ⌘X', 'Copy, paste, cut items'],
  ['⌘D', 'Duplicate selection'],
  ['Delete', 'Delete selection'],
  ['Arrows', 'Nudge (⇧ for 10pt)'],
  ['← →', 'Previous / next page'],
  ['⌘+ ⌘− ⌘0', 'Zoom, fit width'],
  ['⌘F', 'Search'],
  ['⌘S', 'Save now'],
];

function PropertiesTab({ tool, settings, onSettingsChange, selected, onUpdateSelected, onDeleteSelected, onDuplicateSelected }) {
  if (selected.length) {
    const types = [...new Set(selected.map(a => a.type))];
    const single = types.length === 1 ? types[0] : null;
    const group = single === 'whiteout' ? null : GROUP[single];
    const first = selected[0];
    return (
      <div className="space-y-5">
        <div className="text-sm font-medium">{selected.length === 1 ? TYPE_LABELS[first.type] : `${selected.length} items`}</div>
        {group && <Controls group={group} value={first} onChange={patch => onUpdateSelected(patch)} />}
        {(single === 'whiteout' || single === 'redact') && <p className="text-xs leading-relaxed text-amber-300/90">{HINTS[single]}</p>}
        {single === 'image' && (
          <Slider label="Opacity" value={Math.round((first.opacity ?? 1) * 100)} min={10} max={100} unit="%" onChange={v => onUpdateSelected({ opacity: v / 100 })} />
        )}
        <div className="flex gap-2">
          <Button variant="subtle" onClick={onDuplicateSelected}><Copy size={14} />Duplicate</Button>
          <Button variant="subtle" onClick={onDeleteSelected} className="hover:!bg-red-700"><Trash2 size={14} />Delete</Button>
        </div>
      </div>
    );
  }

  const group = GROUP[tool];
  const label = TOOLS.find(t => t.id === tool)?.label;
  return (
    <div className="space-y-5">
      <div>
        <div className="mb-1 text-sm font-medium">{label}</div>
        <p className={`text-xs leading-relaxed ${tool === 'whiteout' || tool === 'redact' ? 'text-amber-300/90' : 'text-neutral-400'}`}>{HINTS[tool]}</p>
      </div>
      {group && <Controls group={group} value={settings[group]} onChange={patch => onSettingsChange(group, patch)} />}
      {tool === 'highlight' && (
        <label className="flex cursor-pointer items-start gap-2 text-sm">
          <input type="checkbox" checked={settings.highlight.snap !== false} onChange={e => onSettingsChange('highlight', { snap: e.target.checked })} className="mt-0.5 h-4 w-4 accent-blue-500" />
          <span>Snap to text<span className="block text-xs text-neutral-500">Fit highlights to the characters you drag over, one per line. Off: highlight the exact box.</span></span>
        </label>
      )}
      {tool === 'select' && (
        <div>
          <div className="mb-2 text-xs uppercase tracking-wide text-neutral-500">Shortcuts</div>
          <dl className="space-y-1.5 text-xs">
            {SHORTCUTS.map(([k, v]) => (
              <div key={k} className="flex justify-between gap-2"><dt className="font-mono text-neutral-300">{k}</dt><dd className="text-right text-neutral-500">{v}</dd></div>
            ))}
          </dl>
        </div>
      )}
    </div>
  );
}

function FormField({ field, onSet }) {
  // Local state shows the change at once; the component is keyed by the
  // field's stored value, so it resets to the PDF's value once that updates.
  const [text, setText] = useState(field.value);
  const [choice, setChoice] = useState(field.value);
  const commonLabel = <div className="mb-1 truncate text-xs text-neutral-400" title={field.name}>{field.name}</div>;
  if (field.type === 'checkbox') {
    return (
      <label className="flex cursor-pointer items-center gap-2 text-sm">
        <input type="checkbox" checked={choice} disabled={field.readOnly} onChange={e => { setChoice(e.target.checked); onSet(field.name, e.target.checked); }} className="h-4 w-4 accent-blue-500" />
        <span className="truncate" title={field.name}>{field.name}</span>
      </label>
    );
  }
  if (field.type === 'dropdown' || field.type === 'radio') {
    return (
      <label className="block">
        {commonLabel}
        <select value={choice} disabled={field.readOnly} onChange={e => { setChoice(e.target.value); onSet(field.name, e.target.value); }}
          className="w-full rounded-md border border-neutral-700 bg-neutral-800 px-2 py-1.5 text-sm">
          <option value="">—</option>
          {field.options.map(o => <option key={o} value={o}>{o}</option>)}
        </select>
      </label>
    );
  }
  const Input = field.multiline ? 'textarea' : 'input';
  return (
    <label className="block">
      {commonLabel}
      <Input value={text} disabled={field.readOnly} maxLength={field.maxLength} rows={3}
        onChange={e => setText(e.target.value)}
        onBlur={() => { if (text !== field.value) onSet(field.name, text); }}
        onKeyDown={e => { if (e.key === 'Enter' && !field.multiline) e.currentTarget.blur(); }}
        className="w-full rounded-md border border-neutral-700 bg-neutral-800 px-2 py-1.5 text-sm" />
    </label>
  );
}

function FormTab({ fields, onSet }) {
  return (
    <div className="space-y-3">
      <p className="flex gap-1.5 text-xs leading-relaxed text-neutral-400"><Info size={14} className="mt-0.5 shrink-0" />Values are written into the PDF's own form fields, so the downloaded file stays fillable.</p>
      {fields.map(f => <FormField key={`${f.name}\u0000${f.value}`} field={f} onSet={onSet} />)}
    </div>
  );
}

export default function SidePanel(props) {
  const { formFields, onSetField } = props;
  const [tab, setTab] = useState('props');
  const hasForm = formFields.length > 0;
  const active = hasForm ? tab : 'props';
  return (
    <aside className="flex w-72 shrink-0 flex-col border-l border-neutral-800 bg-neutral-950">
      <div className="flex border-b border-neutral-800 text-sm">
        <button onClick={() => setTab('props')} className={`flex flex-1 items-center justify-center gap-1.5 py-2.5 ${active === 'props' ? 'text-white' : 'text-neutral-500 hover:text-neutral-300'}`}>
          <SlidersHorizontal size={14} />Properties
        </button>
        {hasForm && (
          <button onClick={() => setTab('form')} className={`flex flex-1 items-center justify-center gap-1.5 py-2.5 ${active === 'form' ? 'text-white' : 'text-neutral-500 hover:text-neutral-300'}`}>
            <ListChecks size={14} />Form <span className="rounded bg-neutral-800 px-1.5 text-xs">{formFields.length}</span>
          </button>
        )}
      </div>
      <div className="flex-1 overflow-y-auto p-4">
        {active === 'form' ? <FormTab fields={formFields} onSet={onSetField} /> : <PropertiesTab {...props} />}
      </div>
    </aside>
  );
}
