import { ClipboardPaste } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TextFountainSender } from '@/components/fountain_qr/TextFountainSender';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import {
  SVG_QR_DISPLAY_SIZE,
  TEXT_FOUNTAIN_MAX_TEXT_BYTES,
  TEXT_FOUNTAIN_TRIGGER_CHAR_COUNT,
} from '@/constants';
import {
  generateFastQrModuleMatrix,
  generateFastQrSvgString,
} from '@/utils/fastQrWasm';
import { renderQrModulesToCanvas } from '@/utils/qrCanvasRenderer';

interface GenerateQRProps {
  /** The text to encode. The parent owns it so it outlives this page. */
  text: string;
  onTextChange: (text: string) => void;
}

const STREAM_PREVIEW_MAX_CHARS = 280;

const GenerateQR = ({
  text: textInput,
  onTextChange: setTextInput,
}: GenerateQRProps) => {
  const [textQrGenerated, setTextQrGenerated] = useState(false);
  const [hasQrFrame, setHasQrFrame] = useState(false);
  const [qrError, setQrError] = useState<string | null>(null);
  const [isOverLimit, setIsOverLimit] = useState(false);
  const [isFountainModeActive, setIsFountainModeActive] = useState(false);
  const qrCanvasRef = useRef<HTMLCanvasElement>(null);

  const getUtf8Bytes = useCallback(
    (value: string) => new TextEncoder().encode(value.trim()),
    [],
  );

  const generateQRCode = useCallback(async (payload: string) => {
    setQrError(null);
    try {
      const canvas = qrCanvasRef.current;
      if (!canvas) {
        console.error('qrCanvasRef.current is null — QR canvas not mounted');
        setQrError('QR canvas not mounted. Please try again.');
        return false;
      }
      const utf8Bytes = new TextEncoder().encode(payload);
      const matrix = await generateFastQrModuleMatrix(utf8Bytes, {
        margin: 1,
        errorCorrectionLevel: 'M',
      });
      renderQrModulesToCanvas(canvas, matrix.moduleCount, matrix.modules, {
        size: SVG_QR_DISPLAY_SIZE,
      });
      setHasQrFrame(true);
      return true;
    } catch (error) {
      setHasQrFrame(false);
      setQrError('Failed to generate QR code. Please try again.');
      console.error('QR Code generation failed:', error);
      return false;
    }
  }, []);

  const generatePlainQROverride = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;

    setIsFountainModeActive(false);
    const success = await generateQRCode(trimmed);
    setTextQrGenerated(success);
    setIsOverLimit(false);
  };

  const generateTextQR = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) {
        setTextQrGenerated(false);
        setIsOverLimit(false);
        setHasQrFrame(false);
        setQrError(null);
        return;
      }

      if (trimmed.length > TEXT_FOUNTAIN_TRIGGER_CHAR_COUNT) {
        setIsOverLimit(true);
        setTextQrGenerated(false);
        setHasQrFrame(false);
        setQrError(null);
        return;
      }

      setIsOverLimit(false);
      const success = await generateQRCode(trimmed);
      setTextQrGenerated(success);
    },
    [generateQRCode],
  );

  const activateFountainMode = () => {
    const trimmed = textInput.trim();
    if (!trimmed) return;

    const textBytes = getUtf8Bytes(trimmed);
    if (textBytes.length > TEXT_FOUNTAIN_MAX_TEXT_BYTES) {
      setQrError(
        `Text is too large for streamlined fountain mode (${textBytes.length} bytes). Max is ${TEXT_FOUNTAIN_MAX_TEXT_BYTES} bytes.`,
      );
      return;
    }

    setQrError(null);
    setTextQrGenerated(false);
    setHasQrFrame(false);
    setIsFountainModeActive(true);
  };

  const resetFountainMode = () => {
    setIsFountainModeActive(false);
    setQrError(null);
    setTextQrGenerated(false);
    setHasQrFrame(false);
  };

  useEffect(() => {
    if (isFountainModeActive) return;
    void generateTextQR(textInput);
  }, [textInput, generateTextQR, isFountainModeActive]);

  const trimmedTextInput = useMemo(() => textInput.trim(), [textInput]);
  const textByteLength = useMemo(
    () => getUtf8Bytes(textInput).length,
    [textInput, getUtf8Bytes],
  );
  const canUseFountainMode = useMemo(
    () => textByteLength > 0 && textByteLength <= TEXT_FOUNTAIN_MAX_TEXT_BYTES,
    [textByteLength],
  );
  const streamPreviewText = useMemo(
    () =>
      trimmedTextInput.length > STREAM_PREVIEW_MAX_CHARS
        ? `${trimmedTextInput.slice(0, STREAM_PREVIEW_MAX_CHARS)}...`
        : trimmedTextInput,
    [trimmedTextInput],
  );

  const handlePaste = async () => {
    try {
      const pasted = await navigator.clipboard.readText();
      // Empty when the clipboard holds no text, such as a copied image; keep
      // what is already typed.
      if (pasted === '') {
        setQrError('The clipboard has no text to paste.');
        return;
      }
      setQrError(null);
      setTextInput(pasted);
    } catch (error) {
      console.error('Clipboard read failed:', error);
      setQrError(
        'Could not read the clipboard. Paste into the text box instead.',
      );
    }
  };

  const handleDownloadSvg = async () => {
    const trimmed = textInput.trim();
    if (!trimmed) return;
    const utf8Bytes = new TextEncoder().encode(trimmed);
    const svg = await generateFastQrSvgString(utf8Bytes, {
      margin: 1,
      errorCorrectionLevel: 'M',
      svgWidth: SVG_QR_DISPLAY_SIZE,
      svgHeight: SVG_QR_DISPLAY_SIZE,
    });
    const blob = new Blob([svg], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'qr-code.svg';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <Card className="gap-3">
        <CardHeader className="text-center">
          <CardTitle>Generate QR Code</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 px-2">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
              <label htmlFor="generate-qr-text">Enter your text:</label>
              <span
                className={
                  textInput.length > TEXT_FOUNTAIN_TRIGGER_CHAR_COUNT
                    ? 'text-orange-600 font-medium'
                    : ''
                }
              >
                {textInput.length} characters ({textByteLength} bytes)
              </span>
            </div>
            {!isFountainModeActive && (
              <>
                <Textarea
                  id="generate-qr-text"
                  value={textInput}
                  onChange={(e) => setTextInput(e.target.value)}
                  placeholder="Type or paste your text here..."
                  // Capped so the QR and the buttons below stay within reach
                  // when the text is long.
                  className="min-h-[100px] max-h-[40vh] overflow-y-auto"
                />
                <div className="flex items-center gap-2 flex-wrap">
                  {typeof navigator.clipboard?.readText === 'function' && (
                    <Button size="sm" onClick={handlePaste}>
                      <ClipboardPaste aria-hidden="true" />
                      Paste
                    </Button>
                  )}
                  <Button
                    size="sm"
                    onClick={() => setTextInput(window.location.origin)}
                    variant="outline"
                  >
                    QR for This Site
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => setTextInput('')}
                    variant="outline"
                    className="ml-auto"
                    disabled={textInput.length === 0}
                  >
                    Clear
                  </Button>
                </div>
              </>
            )}
            {isFountainModeActive && (
              <div className="space-y-2">
                <div className="rounded-md border bg-muted p-3">
                  <p className="text-xs text-muted-foreground mb-1">
                    Text preview (truncated)
                  </p>
                  <p className="text-sm whitespace-pre-wrap break-words">
                    {streamPreviewText}
                  </p>
                </div>
                <p className="text-xs text-amber-600">
                  Streamlined fountain mode is active. Reset the session to edit
                  text.
                </p>
              </div>
            )}
          </div>

          {isOverLimit && !isFountainModeActive && (
            <Alert>
              <AlertDescription className="space-y-3">
                <div className="font-medium flex items-center gap-2">
                  📏 Text is too long for a single QR code ({textInput.length}{' '}
                  characters)
                </div>
                <p className="text-sm text-muted-foreground">
                  You can still try generating one QR code, or switch to
                  streamlined fountain stream mode.
                </p>
                {!canUseFountainMode && (
                  <p className="text-xs text-red-600">
                    Streamlined fountain mode supports up to{' '}
                    {TEXT_FOUNTAIN_MAX_TEXT_BYTES} bytes.
                  </p>
                )}
                <div className="flex gap-3 justify-center flex-wrap pt-2">
                  <Button
                    onClick={() => generatePlainQROverride(textInput)}
                    variant="outline"
                  >
                    Generate QR Anyway
                  </Button>
                  <Button
                    onClick={activateFountainMode}
                    disabled={!canUseFountainMode}
                  >
                    Convert to Fountain Stream
                  </Button>
                </div>
              </AlertDescription>
            </Alert>
          )}

          {qrError && (
            <Alert>
              <AlertDescription className="text-sm text-red-600">
                {qrError}
              </AlertDescription>
            </Alert>
          )}
        </CardContent>
      </Card>

      {isFountainModeActive && (
        <TextFountainSender text={textInput} onReset={resetFountainMode} />
      )}

      {!isFountainModeActive && (
        <Card className={textQrGenerated ? '' : 'hidden'}>
          <CardContent className="text-center">
            <div className="w-[300px] max-w-full mx-auto">
              <canvas
                ref={qrCanvasRef}
                width={SVG_QR_DISPLAY_SIZE}
                height={SVG_QR_DISPLAY_SIZE}
                aria-label="QR Code with text content"
                role="img"
                className={`block w-full h-auto rounded-lg shadow-sm mb-4 bg-white ${hasQrFrame ? 'opacity-100' : 'opacity-0'}`}
              />
            </div>
            <p className="text-sm text-muted-foreground mb-3">
              Scan QR code to read the text
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={handleDownloadSvg}
              disabled={!hasQrFrame}
            >
              Download SVG
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
};

export default GenerateQR;
