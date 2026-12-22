// Images to PDF pages. No DOM here: the browser side (utils/imageFiles.js)
// turns any image file into PNG or JPEG bytes first.
import { PDFDocument } from 'pdf-lib';

// Pixels to points at 96 DPI, the size an image has on screen at 100%.
const PX_TO_PT = 72 / 96;
// PDF viewers handle pages up to 200 inches; scale anything larger down.
const MAX_SIDE = 14400;

export function sniffImageType(bytes) {
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'png';
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'jpg';
  return null;
}

/**
 * The EXIF orientation (1–8) of a JPEG, 1 when it has none. Phones store
 * photos sideways and set this tag; a PDF ignores it, so such photos have to
 * be turned upright before they are embedded.
 */
export function jpegOrientation(bytes) {
  if (sniffImageType(bytes) !== 'jpg') return 1;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 2;
  while (offset + 4 <= view.byteLength) {
    if (view.getUint8(offset) !== 0xff) return 1;
    const marker = view.getUint8(offset + 1);
    const length = view.getUint16(offset + 2);
    if (marker === 0xda || marker === 0xd9) return 1; // image data started: no EXIF
    if (marker === 0xe1 && offset + 10 <= view.byteLength && view.getUint32(offset + 4) === 0x45786966) { // "Exif"
      const tiff = offset + 10;
      const little = view.getUint16(tiff) === 0x4949;
      const u16 = p => view.getUint16(p, little);
      const u32 = p => view.getUint32(p, little);
      const ifd = tiff + u32(tiff + 4);
      if (ifd + 2 > view.byteLength) return 1;
      const count = u16(ifd);
      for (let i = 0; i < count; i++) {
        const entry = ifd + 2 + i * 12;
        if (entry + 12 > view.byteLength) return 1;
        if (u16(entry) === 0x0112) {
          const value = u16(entry + 8);
          return value >= 1 && value <= 8 ? value : 1;
        }
      }
      return 1;
    }
    offset += 2 + length;
  }
  return 1;
}

/**
 * One page per image, each page the image's size at 96 DPI.
 * @param {Array<{ bytes: Uint8Array, type?: 'png'|'jpg' }>} images
 */
export async function imagesToPdf(images) {
  const doc = await PDFDocument.create();
  for (const { bytes, type = sniffImageType(bytes) } of images) {
    const image = type === 'jpg' ? await doc.embedJpg(bytes) : await doc.embedPng(bytes);
    let width = image.width * PX_TO_PT;
    let height = image.height * PX_TO_PT;
    const shrink = Math.min(1, MAX_SIDE / Math.max(width, height));
    width *= shrink;
    height *= shrink;
    doc.addPage([width, height]).drawImage(image, { x: 0, y: 0, width, height });
  }
  return doc.save();
}
