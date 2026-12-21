import { useEffect, useState } from 'react';
import { loadPDFForRendering } from '../utils/pdfUtils';

// Loads the bytes into pdf.js once and shares the document between the page
// view and the thumbnails. The previous document is destroyed when the bytes
// change.
export function usePdfDocument(bytes) {
  const [state, setState] = useState({ doc: null, bytes: null, error: null });

  useEffect(() => {
    if (!bytes) return undefined;
    let cancelled = false;
    let loaded = null;
    loadPDFForRendering(bytes)
      .then(doc => {
        loaded = doc;
        if (cancelled) doc.destroy();
        else setState({ doc, bytes, error: null });
      })
      .catch(error => { if (!cancelled) setState({ doc: null, bytes, error }); });
    return () => {
      cancelled = true;
      // Let in-flight renders of the old document finish before destroying it.
      if (loaded) setTimeout(() => loaded.destroy(), 1000);
    };
  }, [bytes]);

  return bytes && state.bytes === bytes ? state : { doc: state.doc, bytes: state.bytes, error: null, stale: true };
}
