import { useState } from 'react';
import { ImageDown } from 'lucide-react';
import { zipSync } from 'fflate';
import { Modal, Button, Segmented } from './ui';
import { parsePageList } from '../lib/pageList';
import { renderPagesToImages, downloadBlob } from '../utils/imageFiles';

// Save pages as PNG or JPEG images, with every edit applied.
export default function ExportImagesModal({ onClose, getBytes, totalPages, currentPage, fileName, notify }) {
  const base = fileName.replace(/\.pdf$/i, '');
  const [format, setFormat] = useState('png');
  const [dpi, setDpi] = useState(150);
  const [which, setWhich] = useState('all');
  const [pageText, setPageText] = useState('');
  const [progress, setProgress] = useState(null);

  const custom = parsePageList(pageText, totalPages);
  const pages = which === 'all' ? Array.from({ length: totalPages }, (_, i) => i)
    : which === 'current' ? [currentPage]
      : custom || [];

  const run = async () => {
    setProgress({ done: 0, total: pages.length });
    try {
      const bytes = await getBytes();
      const images = await renderPagesToImages(bytes, pages, { format, dpi, onProgress: (done, total) => setProgress({ done, total }) });
      const ext = format === 'jpg' ? 'jpg' : 'png';
      const mime = format === 'jpg' ? 'image/jpeg' : 'image/png';
      if (images.length === 1) {
        downloadBlob(images[0].bytes, `${base}-page-${images[0].page + 1}.${ext}`, mime);
      } else {
        const width = String(totalPages).length;
        const files = Object.fromEntries(images.map(img => [
          `${base}-page-${String(img.page + 1).padStart(width, '0')}.${ext}`, [img.bytes, { level: 0 }],
        ]));
        downloadBlob(zipSync(files), `${base}-images.zip`, 'application/zip');
      }
      notify(`Saved ${images.length} image${images.length === 1 ? '' : 's'}`, 'success');
      onClose();
    } catch (err) {
      console.error(err);
      notify(`Could not export images: ${err.message}`, 'error');
      setProgress(null);
    }
  };

  const busy = progress != null;
  return (
    <Modal title="Export pages as images" icon={ImageDown} onClose={busy ? () => {} : onClose}
      footer={<>
        <Button onClick={onClose} disabled={busy}>Cancel</Button>
        <Button variant="primary" onClick={run} disabled={busy || !pages.length}>
          {busy ? `Rendering ${Math.min(progress.done + 1, progress.total)} of ${progress.total}…` : pages.length > 1 ? `Export ${pages.length} images (.zip)` : 'Export image'}
        </Button>
      </>}>
      <div className="space-y-4 p-4 text-sm">
        <div>
          <div className="mb-1.5 text-xs text-neutral-400">Format</div>
          <Segmented value={format} onChange={setFormat} options={[{ value: 'png', label: 'PNG (sharp)' }, { value: 'jpg', label: 'JPEG (smaller)' }]} />
        </div>
        <div>
          <div className="mb-1.5 text-xs text-neutral-400">Resolution</div>
          <Segmented value={dpi} onChange={setDpi} options={[
            { value: 72, label: '72 DPI' }, { value: 150, label: '150 DPI' }, { value: 300, label: '300 DPI (print)' },
          ]} />
        </div>
        <div>
          <div className="mb-1.5 text-xs text-neutral-400">Pages</div>
          <Segmented value={which} onChange={setWhich} options={[
            { value: 'all', label: `All (${totalPages})` }, { value: 'current', label: `This page (${currentPage + 1})` }, { value: 'custom', label: 'Choose…' },
          ]} />
          {which === 'custom' && (
            <input value={pageText} onChange={e => setPageText(e.target.value)} placeholder="e.g. 1-3, 5, 8-" autoFocus aria-label="Pages to export"
              className={`mt-2 w-full rounded-md border bg-neutral-800 px-3 py-2 ${pageText && !custom ? 'border-red-600' : 'border-neutral-700'}`} />
          )}
        </div>
        <p className="text-xs text-neutral-500">Images include your edits. Several pages download as one .zip file.</p>
      </div>
    </Modal>
  );
}
