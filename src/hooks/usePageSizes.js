import { useEffect, useState } from 'react';

// View size (scale 1, after /Rotate) of every page of a pdf.js document. Keeps
// the previous document's sizes until the new ones are known, so the page list
// does not collapse while a changed document loads.
export function usePageSizes(pdfDoc) {
  const [state, setState] = useState({ doc: null, sizes: null });

  useEffect(() => {
    if (!pdfDoc) return undefined;
    let cancelled = false;
    const all = Array.from({ length: pdfDoc.numPages }, (_, i) => pdfDoc.getPage(i + 1).then(p => {
      const vp = p.getViewport({ scale: 1 });
      return { width: vp.width, height: vp.height };
    }));
    Promise.all(all)
      .then(sizes => { if (!cancelled) setState({ doc: pdfDoc, sizes }); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [pdfDoc]);

  return state.sizes;
}
