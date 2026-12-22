import { describe, it, expect } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { imagesToPdf, jpegOrientation, sniffImageType } from './images';

const fromB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
// 1×1 PNG and 1×1 JPEG.
const PNG = fromB64('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==');
const JPG = fromB64('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=');

// A JPEG start with an EXIF block holding just the orientation tag.
function jpegWithOrientation(value, littleEndian = false) {
  const tiff = littleEndian
    ? [0x49, 0x49, 0x2a, 0x00, 0x08, 0, 0, 0, 1, 0, 0x12, 0x01, 3, 0, 1, 0, 0, 0, value, 0, 0, 0, 0, 0, 0, 0]
    : [0x4d, 0x4d, 0x00, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, value, 0, 0, 0, 0, 0, 0];
  const body = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
  const len = body.length + 2;
  return Uint8Array.from([0xff, 0xd8, 0xff, 0xe1, len >> 8, len & 255, ...body, 0xff, 0xda, 0, 2]);
}

describe('images', () => {
  it('recognises PNG and JPEG', () => {
    expect(sniffImageType(PNG)).toBe('png');
    expect(sniffImageType(JPG)).toBe('jpg');
    expect(sniffImageType(Uint8Array.from([1, 2, 3, 4]))).toBeNull();
  });

  it('reads the EXIF orientation in either byte order', () => {
    expect(jpegOrientation(jpegWithOrientation(6))).toBe(6);
    expect(jpegOrientation(jpegWithOrientation(8, true))).toBe(8);
    expect(jpegOrientation(JPG)).toBe(1);
    expect(jpegOrientation(PNG)).toBe(1);
    expect(jpegOrientation(Uint8Array.from([0xff, 0xd8, 0xff]))).toBe(1);
  });

  it('makes one page per image at 96 DPI', async () => {
    const bytes = await imagesToPdf([{ bytes: PNG }, { bytes: JPG, type: 'jpg' }]);
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(2);
    expect(doc.getPage(0).getSize()).toEqual({ width: 0.75, height: 0.75 });
  });
});
