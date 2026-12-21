import { SwitchCamera } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { useRxingQRScanner } from '@/hooks/useRxingQRScanner';
import {
  decodeQRFromImage,
  MAX_QR_CODES_PER_IMAGE,
} from '@/utils/rxingWorkerUtils';
import { isTextFountainFrame } from '@/utils/textFountainProtocol';
import { OFFLINE_METADATA_MAGIC } from '../constants';
import { TextFountainReceiver } from './fountain_qr/TextFountainReceiver';
import { OfflineMetadataDetails } from './OfflineMetadataDetails';

interface FountainMetadata {
  type: 'METADATA';
  mode: 'fountain';
  version: 1;
  sessionId: number;
  fileName: string;
  fileType: string;
  fileSize: number;
  timestamp: number;
  totalSourceBlocks: number;
  blockSize: number;
  chunkSize: number;
  checksumAlg: 'crc32';
  checksum: string;
  feedbackEnabled: boolean;
  partBasedMode?: boolean;
  partSize?: number;
}

type OfflineMetadata = FountainMetadata;

interface ScanProps {
  onGenerateQR?: (text: string) => void;
  /** Set by the route: `/scan/camera` or `/scan/upload`. */
  mode: 'camera' | 'file';
}

type ScanSource = 'camera' | 'upload';

/** One QR code read from the camera or a picture, by what it holds. */
type ScannedCode =
  | { kind: 'text'; key: string; text: string }
  | {
      kind: 'offline-metadata';
      key: string;
      text: string;
      metadata: OfflineMetadata;
    }
  /**
   * A file transfer's metadata or a frame of a long-text stream, read from a
   * picture. Receiving either takes the camera, so a picture only names it.
   */
  | {
      kind: 'camera-only';
      key: string;
      purpose: 'file-transfer' | 'text-stream';
    };

/** The JSON type of each field every offline metadata QR carries. */
const OFFLINE_METADATA_FIELD_TYPES = {
  version: 'number',
  sessionId: 'number',
  fileName: 'string',
  fileType: 'string',
  fileSize: 'number',
  timestamp: 'number',
  totalSourceBlocks: 'number',
  blockSize: 'number',
  chunkSize: 'number',
  checksumAlg: 'string',
  checksum: 'string',
  feedbackEnabled: 'boolean',
} as const;

/**
 * Checks the fields' types, so a malformed code shows as plain text instead
 * of breaking the render of every result beside it. The protocol's values
 * (version, checksum algorithm, the multipart fields) are not checked here,
 * and `parseLocationMetadata` in `OfflineQRReceiver.tsx` does not check them
 * yet either: a crafted metadata QR can still start a broken transfer.
 */
function isOfflineMetadata(value: unknown): value is OfflineMetadata {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    record.type === 'METADATA' &&
    record.mode === 'fountain' &&
    Object.entries(OFFLINE_METADATA_FIELD_TYPES).every(
      ([field, type]) => typeof record[field] === type,
    )
  );
}

function parseOfflineMetadata(text: string): OfflineMetadata | null {
  if (!text.startsWith(OFFLINE_METADATA_MAGIC)) return null;
  try {
    const parsed: unknown = JSON.parse(
      text.substring(OFFLINE_METADATA_MAGIC.length),
    );
    if (isOfflineMetadata(parsed)) {
      return parsed;
    }
    console.error('Invalid offline metadata structure');
  } catch (error) {
    console.error('Invalid offline metadata in QR code:', error);
  }
  return null;
}

function parseScannedCode(bytes: Uint8Array, source: ScanSource): ScannedCode {
  const key = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(
    '',
  );
  if (isTextFountainFrame(bytes)) {
    return { kind: 'camera-only', key, purpose: 'text-stream' };
  }
  const text = new TextDecoder().decode(bytes);
  const metadata = parseOfflineMetadata(text);
  if (!metadata) return { kind: 'text', key, text };
  return source === 'upload'
    ? { kind: 'camera-only', key, purpose: 'file-transfer' }
    : { kind: 'offline-metadata', key, text, metadata };
}

const Scan = ({ onGenerateQR, mode }: ScanProps) => {
  const navigate = useNavigate();
  const [scannedCodes, setScannedCodes] = useState<ScannedCode[] | null>(null);
  // The reader stopped at its limit, counting repeats of the same code, so
  // the picture may hold codes that are not shown.
  const [readLimitReached, setReadLimitReached] = useState(false);
  const [textFountainModeActive, setTextFountainModeActive] = useState(false);
  const [textFountainInitialFrame, setTextFountainInitialFrame] =
    useState<Uint8Array | null>(null);
  const [scanning, setScanning] = useState(false);
  const [copiedFeedback, setCopiedFeedback] = useState<string | null>(null);
  // Simplified camera handling: only track facing mode categories (environment/back vs user/front)
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>(() =>
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
      ? 'environment'
      : 'user',
  );
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // The camera reads one QR code at a time; a picture can hold several.
  const handleQRScan = useCallback(
    (qrCodes: Uint8Array[], source: ScanSource) => {
      if (!qrCodes || qrCodes.length === 0) {
        return;
      }

      setScanning(false);

      // A frame of a long-text stream seen by the camera starts receiving the
      // stream there.
      if (source === 'camera' && isTextFountainFrame(qrCodes[0])) {
        setScannedCodes(null);
        setTextFountainInitialFrame(qrCodes[0].slice());
        setTextFountainModeActive(true);
        return;
      }

      // The same code printed twice in a picture is shown once.
      const codes = new Map<string, ScannedCode>();
      for (const bytes of qrCodes) {
        const code = parseScannedCode(bytes, source);
        if (!codes.has(code.key)) codes.set(code.key, code);
      }
      console.log('QR codes detected:', [...codes.values()]);

      setTextFountainModeActive(false);
      setTextFountainInitialFrame(null);
      setScannedCodes([...codes.values()]);
      setReadLimitReached(qrCodes.length >= MAX_QR_CODES_PER_IMAGE);
    },
    [],
  );

  const handleCameraScan = useCallback(
    (qrCodes: Uint8Array[]) => handleQRScan(qrCodes, 'camera'),
    [handleQRScan],
  );

  // Handle camera errors
  const handleCameraError = useCallback((error: string) => {
    setCameraError(error);
    setScanning(false);
  }, []);

  const { videoRef, canvasRef, availableCameras } = useRxingQRScanner({
    onScan: handleCameraScan,
    onError: handleCameraError,
    isScanning: scanning,
    facingMode: facingMode,
    readerOptions: {
      tryHarder: true,
      tryInvert: true,
      binarizer: 'hybrid',
      binarizerFallback: true,
    },
  });

  const copyToClipboard = async (text: string, label?: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedFeedback(label || 'Copied!');
      setTimeout(() => setCopiedFeedback(null), 2000);
    } catch {
      const textArea = document.createElement('textarea');
      textArea.value = text;
      document.body.appendChild(textArea);
      textArea.select();
      document.execCommand('copy');
      document.body.removeChild(textArea);
      setCopiedFeedback(label || 'Copied!');
      setTimeout(() => setCopiedFeedback(null), 2000);
    }
  };

  const renderTextWithLinks = (text: string) => {
    const urlRegex = /(https?:\/\/[^\s]+)/g;
    const parts = text.split(urlRegex);

    return parts.map((part) => {
      if (part.match(urlRegex)) {
        return (
          <a
            key={`url-${part}`}
            href={part}
            target="_blank"
            rel="noopener noreferrer"
            className="text-blue-600 hover:text-blue-800 underline break-all"
          >
            {part}
          </a>
        );
      }
      return part;
    });
  };

  const handleProceedToOfflineReceive = (metadata: OfflineMetadata) => {
    navigate('/offline/receive', { state: { metadata } });
  };

  const renderScannedCode = (code: ScannedCode) => {
    if (code.kind === 'camera-only') {
      return (
        <Alert className="text-left">
          <AlertDescription className="space-y-3">
            <p>
              {code.purpose === 'file-transfer'
                ? '📡 This QR code starts a file transfer, which is received with the camera.'
                : '📶 This QR code is a frame of an animated long-text stream. Scan the animation with the camera to receive the text.'}
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => navigate('/scan/camera')}
            >
              📷 Scan with the Camera
            </Button>
          </AlertDescription>
        </Alert>
      );
    }

    return (
      <>
        {code.kind === 'offline-metadata' && (
          <>
            <Alert className="bg-amber-50 border-amber-200">
              <AlertDescription className="space-y-2">
                <div className="font-medium flex items-center gap-2">
                  📡 Offline File Transfer Detected
                </div>
                <p className="text-sm text-muted-foreground">
                  This QR code contains metadata for an offline file transfer.
                  Click below to proceed to receive the file data.
                </p>
              </AlertDescription>
            </Alert>
            <div className="flex justify-center">
              <Button
                onClick={() => handleProceedToOfflineReceive(code.metadata)}
                className="flex items-center gap-2"
              >
                📡 Proceed to Receive Data
              </Button>
            </div>
            <OfflineMetadataDetails
              metadata={{
                fileName: code.metadata.fileName,
                fileSize: code.metadata.fileSize,
                totalSourceBlocks: code.metadata.totalSourceBlocks,
              }}
            />
          </>
        )}
        <div className="bg-muted p-4 rounded-md font-mono text-sm whitespace-pre-wrap break-words max-h-[300px] overflow-y-auto text-left">
          {renderTextWithLinks(code.text)}
        </div>
        <div className="flex justify-center gap-3 flex-wrap">
          <Button variant="outline" onClick={() => copyToClipboard(code.text)}>
            📋 Copy Text
          </Button>
          {onGenerateQR && code.kind === 'text' && (
            <Button onClick={() => onGenerateQR(code.text)}>
              🔄 Generate QR Code from Result
            </Button>
          )}
        </div>
      </>
    );
  };

  const startScanning = () => {
    setCameraError(null);
    setScanning(true);
  };

  const stopScanning = () => {
    setScanning(false);
  };

  const toggleFacingMode = () => {
    const nextMode: 'environment' | 'user' =
      facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextMode);
    // The hook will automatically restart the camera with the new facingMode
  };

  // From a result back to scanning: the camera page reopens the camera at
  // once, the upload page goes back to its file picker.
  const scanAnother = () => {
    setScannedCodes(null);
    if (mode === 'camera') {
      startScanning();
    }
  };

  const handleFileUpload = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setUploadError(null);
    try {
      console.log('Processing uploaded image for QR code...');

      const results = await decodeQRFromImage(file);

      if (results.length === 0) {
        setUploadError(
          'No QR code found in that image. Try a sharper or closer picture.',
        );
      } else {
        console.log('QR codes detected from uploaded image:', results);
        handleQRScan(results, 'upload');
      }
    } catch (error) {
      console.error('Failed to scan QR code from image:', error);
      setUploadError(
        'No QR code found in that image. Try a sharper or closer picture.',
      );
    }

    // Clear the file input so the same file can be picked again
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: only run unmount cleanup; including stopScanning would re-subscribe each call change
  useEffect(() => {
    return () => {
      stopScanning();
    };
  }, []);

  return (
    <div className="space-y-6">
      {copiedFeedback && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 bg-green-600 text-white px-4 py-2 rounded-md shadow-lg z-50 animate-in fade-in slide-in-from-top-2">
          ✓ {copiedFeedback}
        </div>
      )}

      {textFountainModeActive && textFountainInitialFrame != null && (
        <TextFountainReceiver
          initialFrame={textFountainInitialFrame}
          onReset={() => {
            setTextFountainModeActive(false);
            setTextFountainInitialFrame(null);
            setScannedCodes(null);
            setScanning(false);
            setCameraError(null);
          }}
        />
      )}

      {!textFountainModeActive && !scanning && !scannedCodes && (
        <Card>
          <CardContent className="p-4 sm:p-8 text-center">
            <div className="space-y-4 sm:space-y-6">
              <div className="hidden sm:block text-6xl">📷</div>
              <div className="space-y-2">
                <h2 className="text-2xl font-bold">Scan QR Code</h2>
                <p className="text-sm sm:text-base text-muted-foreground max-w-md mx-auto">
                  Scan any QR code to view its content. Supports offline
                  transfer metadata, plain text, and streamlined long-text
                  fountain streams.
                </p>
              </div>

              {/* Mode selection */}
              <div className="flex justify-center gap-2 mb-4">
                <NavLink to="/scan/camera">
                  {({ isActive }) => (
                    <Button
                      variant={isActive ? 'default' : 'outline'}
                      size="sm"
                    >
                      📷 Camera
                    </Button>
                  )}
                </NavLink>
                <NavLink to="/scan/upload">
                  {({ isActive }) => (
                    <Button
                      variant={isActive ? 'default' : 'outline'}
                      size="sm"
                    >
                      📁 Upload Image
                    </Button>
                  )}
                </NavLink>
              </div>

              {mode === 'camera' ? (
                <div className="space-y-4">
                  {cameraError && (
                    <Alert variant="destructive" className="text-left">
                      <AlertDescription className="space-y-3">
                        <p>{cameraError}</p>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => navigate('/scan/upload')}
                        >
                          🖼️ Upload Image
                        </Button>
                      </AlertDescription>
                    </Alert>
                  )}
                  <button
                    type="button"
                    onClick={startScanning}
                    className="w-full cursor-pointer border-2 border-dashed border-gray-300 rounded-lg p-8 hover:border-gray-400 transition-colors"
                  >
                    <div className="space-y-2">
                      <div className="text-4xl">📷</div>
                      <div className="text-sm font-medium text-gray-700">
                        Tap to start the camera
                      </div>
                      <div className="text-xs text-gray-500">
                        Point camera at QR code to scan
                      </div>
                    </div>
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  {uploadError && (
                    <Alert variant="destructive" className="text-left">
                      <AlertDescription>{uploadError}</AlertDescription>
                    </Alert>
                  )}
                  <label htmlFor="qr-image-upload" className="cursor-pointer">
                    <div className="border-2 border-dashed border-gray-300 rounded-lg p-8 hover:border-gray-400 transition-colors">
                      <div className="space-y-2">
                        <div className="text-4xl">🖼️</div>
                        <div className="text-sm font-medium text-gray-700">
                          Tap to choose an image containing a QR code
                        </div>
                        <div className="text-xs text-gray-500">
                          Reads up to {MAX_QR_CODES_PER_IMAGE} QR codes in one
                          picture. Supports JPG, PNG, GIF, WebP
                        </div>
                      </div>
                    </div>
                  </label>
                  <input
                    id="qr-image-upload"
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {!textFountainModeActive && scanning && (
        <Card>
          <CardContent className="p-2 sm:p-8 text-center">
            <div className="space-y-4">
              <video
                ref={videoRef}
                className="w-full max-w-md rounded-lg bg-black mx-auto"
                playsInline
                muted
                autoPlay
              />
              <canvas ref={canvasRef} className="hidden" />
              <p className="text-sm text-muted-foreground">
                Point the camera at a QR code
              </p>
              {cameraError && (
                <p className="text-xs text-red-600">{cameraError}</p>
              )}
              <div className="flex items-center justify-center gap-3 flex-wrap pb-2 sm:pb-0">
                {availableCameras.length > 1 && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={toggleFacingMode}
                  >
                    <SwitchCamera aria-hidden="true" />
                    {facingMode === 'environment'
                      ? 'Use Front Camera'
                      : 'Use Back Camera'}
                  </Button>
                )}
                <Button variant="outline" onClick={stopScanning}>
                  Stop Scanning
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {!textFountainModeActive && scannedCodes && (
        <Card>
          <CardHeader className="text-center">
            <CardTitle className="text-green-600 flex items-center justify-center gap-2">
              {scannedCodes.length === 1
                ? '✅ QR Code Scanned'
                : `✅ ${scannedCodes.length} QR Codes Found`}
            </CardTitle>
            {readLimitReached && (
              <CardDescription>
                Reached the {MAX_QR_CODES_PER_IMAGE}-code detection limit.
                Additional QR codes may not be shown.
              </CardDescription>
            )}
          </CardHeader>
          <CardContent className="space-y-4">
            {scannedCodes.map((code, index) => (
              <div
                key={code.key}
                className={
                  scannedCodes.length > 1
                    ? 'space-y-3 border rounded-lg p-3 sm:p-4'
                    : 'space-y-3'
                }
              >
                {scannedCodes.length > 1 && (
                  <div className="text-sm font-semibold text-muted-foreground">
                    QR code {index + 1}
                  </div>
                )}
                {renderScannedCode(code)}
              </div>
            ))}
            <div className="flex justify-center">
              <Button onClick={scanAnother}>📷 Scan Another QR</Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
};

export default Scan;
