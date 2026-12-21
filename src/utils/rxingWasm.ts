import initRxingWasm, {
  type ReadOptions,
  read_qr_codes_rgba,
} from '@andrewtheguy/rxing-wasm';
import rxingWasmUrl from '@andrewtheguy/rxing-wasm/rxing_wasm_bg.wasm?url';

/**
 * Which binarizer to apply when thresholding the luminance buffer.
 * - `'hybrid'` (default) — rxing's adaptive `HybridBinarizer`, equivalent to
 *   zxing-wasm's `"LocalAverage"`. Per-8×8-block thresholds; robust to
 *   uneven illumination (vignetting, glare, gradients) but slower.
 * - `'global_histogram'` — rxing's `GlobalHistogramBinarizer`, equivalent to
 *   zxing-wasm's `"GlobalHistogram"`. Single image-wide threshold; faster
 *   but defeated by uneven lighting. Decodes stylized clean-bg QRs that
 *   confuse Hybrid's local thresholds (e.g. colored finder patterns).
 *
 * The two binarizers fail on disjoint inputs — use `binarizerFallback` to
 * cover both failure modes at the cost of an extra pipeline pass.
 *
 * `'fixed'` and `'boolcast'` from zxing-wasm are intentionally omitted —
 * rxing-vendored doesn't ship them.
 */
export type Binarizer = NonNullable<ReadOptions['binarizer']>;

export interface RxingReaderOptions {
  /**
   * Spend more time looking for finder patterns by densifying the scan
   * (rxing's `TryHarder` hint).
   */
  tryHarder?: boolean;
  /**
   * Retry with the BitMatrix flipped if the first pass yields no result.
   * Covers white-on-dark / inverted-reflectance codes. Mirrors zxing-wasm's
   * option of the same name.
   */
  tryInvert?: boolean;
  /**
   * Primary binarizer. Default `'hybrid'`, matching upstream zxing-wasm's
   * `LocalAverage` default.
   */
  binarizer?: Binarizer;
  /**
   * When `true` and the primary binarizer produces no results, retry the
   * full pipeline once with the opposite binarizer. Default `false`,
   * matching upstream which picks one binarizer per call. Enable on
   * one-shot image-upload paths where robustness matters more than cost;
   * leave disabled on battery-critical live scanning loops.
   */
  binarizerFallback?: boolean;
  /**
   * Stop after this many QR codes. Default 1, so the live camera scanners
   * stop at the first valid detection; a picture upload asks for more.
   */
  maxSymbols?: number;
}

let wasmInitialized = false;
let wasmInitPromise: Promise<void> | null = null;

export async function ensureRxingWasmInit(): Promise<void> {
  if (wasmInitialized) return;

  if (!wasmInitPromise) {
    wasmInitPromise = (async () => {
      await initRxingWasm({ module_or_path: rxingWasmUrl });
      wasmInitialized = true;
    })().catch((error) => {
      wasmInitPromise = null;
      throw error;
    });
  }

  await wasmInitPromise;
}

export async function readQrCodesFromRgba(
  rgba: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  options: RxingReaderOptions = {},
): Promise<Uint8Array[]> {
  await ensureRxingWasmInit();

  const {
    tryHarder = false,
    tryInvert = false,
    binarizer = 'hybrid',
    binarizerFallback = false,
    maxSymbols = 1,
  } = options;

  return read_qr_codes_rgba(rgba, width, height, {
    try_harder: tryHarder,
    try_invert: tryInvert,
    binarizer,
    binarizer_fallback: binarizerFallback,
    max_symbols: maxSymbols,
  });
}

export function readQrCodesFromImageData(
  imageData: ImageData,
  options: RxingReaderOptions = {},
): Promise<Uint8Array[]> {
  return readQrCodesFromRgba(
    imageData.data,
    imageData.width,
    imageData.height,
    options,
  );
}
