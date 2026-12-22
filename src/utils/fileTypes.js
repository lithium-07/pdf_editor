// File-type checks, kept apart from the PDF libraries so the start screen
// can use them without loading those.
export const isPdfFile = f => !!f && (f.type === 'application/pdf' || /\.pdf$/i.test(f.name));
export const isImageFile = f => !!f && (/^image\//.test(f.type) || /\.(png|jpe?g|gif|webp|bmp|avif|svg)$/i.test(f.name));
