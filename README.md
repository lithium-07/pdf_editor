# PDF Studio

A PDF editor that runs entirely in the browser. Files are processed locally and saved in the browser's IndexedDB; nothing is uploaded.

## What it does

**Annotate:** text (three font families, bold, italic, size, colour), highlights that snap to the PDF's text, freehand drawing, rectangle, ellipse, line, arrow, whiteout, images and signatures (draw, type or upload; saved for reuse). Select, move, resize, restyle, copy/paste (also across pages), duplicate, nudge and erase.

**Comment:** sticky notes with author and colour, listed in a Comments tab. They are saved as standard PDF comments, and comments already in a PDF open as editable notes.

**Search:** find text across the document (⌘F), step through matches, and highlight or redact every match at once.

**Redact:** mark areas to remove. On download, each page with a redaction is flattened to an image with the boxes burned in, and its original content (text, fonts, images, form fields, annotations) is deleted from the file.

**Pages:** all pages in one scrolling view; rotate, delete, duplicate, insert blank pages, drag to reorder, merge with other PDFs or images, split by ranges, extract pages (`1-3, 5, 8-`), split every N pages, add page numbers and watermarks.

**Images:** open or drop images (PNG, JPEG, WebP, GIF, SVG, ...) to make a PDF, one page per image, with phone photos turned upright; several files are combined in order. Export pages as PNG or JPEG at 72, 150 or 300 DPI (several pages as a .zip).

**Forms:** fill text fields, checkboxes, dropdowns and radio groups. Values go into the PDF's own form fields, so the downloaded file stays fillable.

**Everywhere:** undo/redo for every change (page operations included), autosave with "continue editing" on the start screen, fit-width and keyboard/trackpad zoom, keyboard shortcuts (listed in the side panel).

**Download** writes every annotation into the PDF as real PDF content: vector shapes, text in standard PDF fonts, embedded images. Text the standard fonts cannot encode (emoji, CJK, Cyrillic) is embedded as an image.

> Whiteout only hides content visually: the original text is still in the file. Use Redact for anything sensitive. Text elsewhere on a redacted page stops being selectable, because the page becomes an image.

## Development

```sh
make start      # installs dependencies if needed, serves http://localhost:5173 and opens it
make test       # unit tests (Vitest)
make lint
make check      # lint + test + build
make            # list every target
```

`make start PORT=3000` changes the port and `make start OPEN=` keeps the browser closed. The npm scripts (`npm run dev`, `npm test`, `npm run lint`, `npm run build`) still work if you don't have `make`.

## How it fits together

- `src/App.jsx`: the start screen. The editor (`src/Editor.jsx`) and its libraries load only when a document opens; they are fetched in the background while the start screen is idle.
- `src/components/DocumentView.jsx`: the scrolling page column. Only pages near the viewport render a canvas and an annotation layer.
- `src/lib/annotations.js`: the annotation model. One list per page, stored in view space (the page as shown at 100%, after its rotation), so annotations are independent of zoom. Includes the page operations that keep annotations attached to their page.
- `src/lib/geometry.js`: maps view space to PDF user space for any page rotation and crop box.
- `src/lib/exportPdf.js`: writes annotations into the PDF with pdf-lib.
- `src/lib/pdfOps.js`: document operations on PDF bytes (rotate, reorder, merge, split, forms, ...).
- `src/lib/textIndex.js`: page text with character positions from pdf.js, for search and snapping highlights.
- `src/lib/redact.js`: redaction, including the clean-up that deletes objects nothing refers to (pdf-lib otherwise writes removed objects back out).
- `src/lib/notes.js`: sticky notes to and from PDF Text annotations.
- `src/lib/images.js`, `src/utils/imageFiles.js`: images to PDF pages and pages to images.
- `src/components/AnnotationLayer.jsx`: the Fabric.js canvas over each page, synced with the model by annotation id.
- `src/hooks/useHistory.js`: undo history over `{ bytes, pages }`; every edit is a commit.
- `src/utils/pdfUtils.js`: pdf.js rendering. pdf.js takes ownership of the buffer it is given, so it always gets a copy.
