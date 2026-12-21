import { newId } from './annotations';

export const NUMBER_FORMATS = {
  plain: { label: '1', make: (n) => `${n}` },
  page: { label: 'Page 1', make: (n) => `Page ${n}` },
  pageOf: { label: 'Page 1 of 9', make: (n, t) => `Page ${n} of ${t}` },
  slash: { label: '1 / 9', make: (n, t) => `${n} / ${t}` },
};

export const POSITIONS = ['top-left', 'top-center', 'top-right', 'bottom-left', 'bottom-center', 'bottom-right'];

/**
 * Page-number text annotations for every page.
 * sizes: view size of each page; measure(ann) -> { width, height }.
 */
export function pageNumberAnnotations(sizes, opts, measure) {
  const { format = 'plain', position = 'bottom-center', fontSize = 10, margin = 28, startAt = 1, skipFirst = false, color = '#111827' } = opts;
  const total = sizes.length - (skipFirst ? 1 : 0) + startAt - 1;
  return sizes.map((size, i) => {
    if (skipFirst && i === 0) return null;
    const n = i + startAt - (skipFirst ? 1 : 0);
    const base = { id: newId(), type: 'text', text: NUMBER_FORMATS[format].make(n, total), fontSize, color, fontFamily: 'sans' };
    const { width, height } = measure(base);
    const [v, h] = position.split('-');
    const x = h === 'left' ? margin : h === 'right' ? size.width - margin - width : (size.width - width) / 2;
    const y = v === 'top' ? margin - height / 2 : size.height - margin - height / 2;
    return { ...base, x, y, width, height };
  });
}

export function watermarkAnnotations(sizes, opts, measure) {
  const { text = 'CONFIDENTIAL', fontSize = 64, color = '#9ca3af', opacity = 0.35, bold = true } = opts;
  return sizes.map(size => {
    const base = { id: newId(), type: 'text', text, fontSize, color, opacity, bold, fontFamily: 'sans' };
    const { width, height } = measure(base);
    return { ...base, x: (size.width - width) / 2, y: (size.height - height) / 2, width, height };
  });
}
