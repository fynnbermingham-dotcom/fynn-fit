/**
 * Photo preparation: every photo is decoded, scaled down and re-encoded as a
 * JPEG on the device before anything is done with it. That keeps uploads to
 * the AI small and fast, strips location data, and turns formats such as
 * HEIC into something every service accepts.
 */

export interface PreparedImage {
  blob: Blob;
  mediaType: 'image/jpeg';
  /** Base64 without the `data:` prefix. */
  base64: string;
  width: number;
  height: number;
}

type Drawable = HTMLImageElement | HTMLCanvasElement | HTMLVideoElement | ImageBitmap;

function sizeOf(source: Drawable): { width: number; height: number } {
  if (source instanceof HTMLVideoElement) return { width: source.videoWidth, height: source.videoHeight };
  if (source instanceof HTMLImageElement) return { width: source.naturalWidth, height: source.naturalHeight };
  return { width: source.width, height: source.height };
}

/** Decodes an image file. The browser applies the photo's EXIF rotation. */
export function loadImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('This file could not be opened as a photo.'));
    };
    image.src = url;
  });
}

/** Draws a source onto a new canvas, scaled so its long edge fits `maxEdge`. */
export function drawScaled(source: Drawable, maxEdge: number): HTMLCanvasElement {
  const { width, height } = sizeOf(source);
  if (!(width > 0) || !(height > 0)) throw new Error('The photo is empty.');
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('The photo could not be processed on this device.');
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export function canvasToBlob(canvas: HTMLCanvasElement, quality = 0.85): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('The photo could not be processed on this device.'))),
      'image/jpeg',
      quality,
    );
  });
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? '');
      resolve(result.slice(result.indexOf(',') + 1));
    };
    reader.onerror = () => reject(reader.error ?? new Error('The photo could not be read.'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Scales a photo (file, canvas or video frame) to at most `maxEdge` pixels
 * and returns it as a JPEG, ready to send.
 */
export async function prepareImage(source: Blob | Drawable, maxEdge: number, quality = 0.85): Promise<PreparedImage> {
  const drawable = source instanceof Blob ? await loadImage(source) : source;
  const canvas = drawScaled(drawable, maxEdge);
  const blob = await canvasToBlob(canvas, quality);
  return { blob, mediaType: 'image/jpeg', base64: await blobToBase64(blob), width: canvas.width, height: canvas.height };
}

/** A small square thumbnail as a `data:` URL, for the food list. */
export async function makeThumbnail(source: Blob | Drawable, size = 144): Promise<string | undefined> {
  try {
    const drawable = source instanceof Blob ? await loadImage(source) : source;
    const { width, height } = sizeOf(drawable);
    if (!(width > 0) || !(height > 0)) return undefined;
    const side = Math.min(width, height);
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext('2d');
    if (!context) return undefined;
    context.imageSmoothingQuality = 'high';
    // Centre crop to a square.
    context.drawImage(drawable, (width - side) / 2, (height - side) / 2, side, side, 0, 0, size, size);
    return canvas.toDataURL('image/jpeg', 0.72);
  } catch {
    return undefined;
  }
}
