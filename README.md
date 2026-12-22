# PDF Studio

A PDF editor that runs entirely in the browser. Files are processed locally and saved in the browser's IndexedDB; nothing is uploaded.

## What it does

**Annotate:** text (three font families, bold, italic, size, colour), highlight, freehand drawing, rectangle, ellipse, line, arrow, whiteout, images and signatures (draw, type or upload; saved for reuse). Select, move, resize, restyle, copy/paste (also across pages), duplicate, nudge and erase.

**Pages:** rotate, delete, duplicate, insert blank pages, drag to reorder, merge with other PDFs, split by ranges, extract pages (`1-3, 5, 8-`), split every N pages, add page numbers and watermarks.

**Forms:** fill text fields, checkboxes, dropdowns and radio groups. Values go into the PDF's own form fields, so the downloaded file stays fillable.

**Everywhere:** undo/redo for every change (page operations included), autosave with "continue editing" on the start screen, fit-width and keyboard/trackpad zoom, keyboard shortcuts (listed in the side panel).

**Download** writes every annotation into the PDF as real PDF content: vector shapes, text in standard PDF fonts, embedded images. Text the standard fonts cannot encode (emoji, CJK, Cyrillic) is embedded as an image.

> Whiteout only hides content visually. The original text is still in the file, so it is not redaction.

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

- `src/lib/annotations.js`: the annotation model. One list per page, stored in view space (the page as shown at 100%, after its rotation), so annotations are independent of zoom. Includes the page operations that keep annotations attached to their page.
- `src/lib/geometry.js`: maps view space to PDF user space for any page rotation and crop box.
- `src/lib/exportPdf.js`: writes annotations into the PDF with pdf-lib.
- `src/lib/pdfOps.js`: document operations on PDF bytes (rotate, reorder, merge, split, forms, ...).
- `src/components/AnnotationLayer.jsx`: the Fabric.js canvas over each page, synced with the model by annotation id.
- `src/hooks/useHistory.js`: undo history over `{ bytes, pages }`; every edit is a commit.
- `src/utils/pdfUtils.js`: pdf.js rendering. pdf.js takes ownership of the buffer it is given, so it always gets a copy.
