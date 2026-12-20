/**
 * Barcode reading for retail codes (EAN-13, EAN-8, UPC-A, UPC-E) and QR codes
 * with a GS1 Digital Link (the QR codes that are replacing barcodes on packs).
 *
 * Uses the browser's built-in `BarcodeDetector` where it exists (Chrome,
 * Android) and otherwise a WebAssembly build of ZXing, which is what runs on
 * iPhone. The WebAssembly file ships with the app, so scanning works offline.
 */
import { expandUpcE, gtinFromDigitalLink, isValidGtin } from '@/domain/barcode';
import { drawScaled, loadImage } from './image';

export type BarcodeSource = HTMLVideoElement | HTMLCanvasElement | Blob;

export interface BarcodeReader {
  readonly engine: 'native' | 'wasm';
  /** The first valid retail barcode in the image, or undefined. */
  detect(source: BarcodeSource): Promise<string | undefined>;
}

// --- Built-in detector -----------------------------------------------------

interface DetectedBarcode {
  rawValue: string;
  format: string;
}
interface NativeDetector {
  detect(source: ImageBitmapSource): Promise<DetectedBarcode[]>;
}
interface NativeDetectorConstructor {
  new (options?: { formats: string[] }): NativeDetector;
  getSupportedFormats(): Promise<string[]>;
}

const NATIVE_FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'qr_code'];

/**
 * Returns the digits of a correctly read retail code. UPC-E, the short code
 * on small packages, is expanded to the UPC-A that product databases use.
 */
function normalizeCode(text: string, isUpcE: boolean, isQr = false): string | undefined {
  if (isQr) return gtinFromDigitalLink(text);
  const digits = text.replace(/\D/g, '');
  if (isUpcE) return expandUpcE(digits);
  return isValidGtin(digits) ? digits : undefined;
}

async function createNativeReader(): Promise<BarcodeReader | undefined> {
  const Detector = (globalThis as { BarcodeDetector?: NativeDetectorConstructor }).BarcodeDetector;
  if (!Detector) return undefined;
  try {
    const supported = await Detector.getSupportedFormats();
    const formats = NATIVE_FORMATS.filter((format) => supported.includes(format));
    if (!formats.includes('ean_13')) return undefined;
    const detector = new Detector({ formats });
    return {
      engine: 'native',
      async detect(source) {
        const input = source instanceof Blob ? await loadImage(source) : source;
        const results = await detector.detect(input);
        for (const result of results) {
          const code = normalizeCode(result.rawValue, result.format === 'upc_e', result.format === 'qr_code');
          if (code) return code;
        }
        return undefined;
      },
    };
  } catch {
    return undefined;
  }
}

// --- ZXing (WebAssembly) ---------------------------------------------------

async function createWasmReader(): Promise<BarcodeReader> {
  const [{ prepareZXingModule, readBarcodes }, { default: wasmUrl }] = await Promise.all([
    import('zxing-wasm/reader'),
    import('zxing-wasm/reader/zxing_reader.wasm?url'),
  ]);
  // Load the .wasm file from the app itself instead of a public CDN.
  await prepareZXingModule({
    overrides: {
      locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasmUrl : prefix + path),
    },
    fireImmediately: true,
  });

  const toImageData = async (source: BarcodeSource, maxEdge: number): Promise<ImageData> => {
    const drawable = source instanceof Blob ? await loadImage(source) : source;
    const canvas = drawScaled(drawable, maxEdge);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('The image could not be read.');
    return context.getImageData(0, 0, canvas.width, canvas.height);
  };

  return {
    engine: 'wasm',
    async detect(source) {
      // Live frames are kept small for speed; still photos get more pixels
      // and a more thorough search.
      const still = source instanceof Blob || source instanceof HTMLCanvasElement;
      const imageData = await toImageData(source, still ? 1600 : 960);
      const results = await readBarcodes(imageData, {
        formats: ['EAN13', 'EAN8', 'UPCA', 'UPCE', 'QRCode'],
        tryHarder: true,
        tryRotate: still,
        tryInvert: false,
        tryDownscale: still,
        maxNumberOfSymbols: 2,
      });
      for (const result of results) {
        if (!result.isValid) continue;
        const code = normalizeCode(result.text, result.format === 'UPCE', result.format === 'QRCode');
        if (code) return code;
      }
      return undefined;
    },
  };
}

let readerPromise: Promise<BarcodeReader> | undefined;

/** Returns the shared reader, creating it on first use. */
export function getBarcodeReader(): Promise<BarcodeReader> {
  readerPromise ??= (async () => (await createNativeReader()) ?? (await createWasmReader()))();
  // A failed load (for example offline before the first visit finished
  // caching) should be retried next time instead of being remembered.
  readerPromise.catch(() => {
    readerPromise = undefined;
  });
  return readerPromise;
}
