import type { RxingReaderOptions } from '@/utils/rxingWasm';
import RxingWorker from '@/workers/rxing-qr-scanner.worker?worker';

interface ScanResult {
  type: 'result';
  data: Uint8Array[];
  error?: string;
}

// Default maximized detection options for one-shot image-upload decoding:
// every robustness knob on, including the binarizer fallback so that an
// initial miss on the primary HybridBinarizer triggers a retry on
// GlobalHistogramBinarizer. The two binarizers fail on disjoint inputs
// (Hybrid loses on stylized clean-bg QRs with colored finders; Global loses
// on uneven illumination), so the fallback covers both at the cost of one
// extra full pipeline pass — acceptable for a one-shot upload, not for the
// 30fps live scanner (see `FountainQRDataScanner.tsx`). A picture can hold
// several QR codes, so it reads up to `MAX_QR_CODES_PER_IMAGE` of them.
// Known limit: `tryInvert` retries inverted only when the first pass finds
// nothing, so in a picture with both dark-on-light and light-on-dark codes
// only the dark-on-light ones are read. A second inverted pass would cover
// it at the cost of decoding every upload twice.
export const MAX_QR_CODES_PER_IMAGE = 16;

const MAXIMIZED_DETECTION_OPTIONS: RxingReaderOptions = {
  tryHarder: true,
  tryInvert: true,
  binarizer: 'hybrid',
  binarizerFallback: true,
  maxSymbols: MAX_QR_CODES_PER_IMAGE,
};

/**
 * Decode QR codes from an image file using a web worker.
 */
export function decodeQRFromImage(
  file: File,
  readerOptions?: RxingReaderOptions,
): Promise<Uint8Array[]> {
  return new Promise((resolve, reject) => {
    const imageUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Failed to get canvas context'));
          return;
        }

        ctx.drawImage(img, 0, 0);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);

        const worker = new RxingWorker();

        worker.onmessage = (event: MessageEvent<ScanResult>) => {
          if (event.data.type === 'result') {
            worker.terminate();
            worker.onmessage = null;

            if (event.data.error) {
              reject(new Error(event.data.error));
            } else {
              resolve(event.data.data);
            }
          } else {
            worker.terminate();
            worker.onmessage = null;
            reject(
              new Error(
                `Unexpected message type from worker: ${event.data.type}`,
              ),
            );
          }
        };

        worker.onerror = (err) => {
          worker.terminate();
          reject(err);
        };

        worker.postMessage(
          {
            type: 'scan',
            imageData,
            options: readerOptions || MAXIMIZED_DETECTION_OPTIONS,
          },
          [imageData.data.buffer],
        );
      } catch (err) {
        reject(err);
      } finally {
        URL.revokeObjectURL(imageUrl);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(imageUrl);
      reject(new Error('Failed to load image'));
    };

    img.src = imageUrl;
  });
}

/**
 * Decode QR codes from ImageData using a web worker.
 */
export function decodeQRFromImageData(
  imageData: ImageData,
  readerOptions?: RxingReaderOptions,
): Promise<Uint8Array[]> {
  return new Promise((resolve, reject) => {
    const worker = new RxingWorker();

    worker.onmessage = (event: MessageEvent<ScanResult>) => {
      if (event.data.type === 'result') {
        worker.terminate();
        worker.onmessage = null;

        if (event.data.error) {
          reject(new Error(event.data.error));
        } else {
          resolve(event.data.data);
        }
      } else {
        worker.terminate();
        worker.onmessage = null;
        reject(
          new Error(`Unexpected message type from worker: ${event.data.type}`),
        );
      }
    };

    worker.onerror = (err) => {
      worker.terminate();
      reject(err);
    };

    worker.postMessage(
      {
        type: 'scan',
        imageData,
        options: readerOptions || MAXIMIZED_DETECTION_OPTIONS,
      },
      [imageData.data.buffer],
    );
  });
}
