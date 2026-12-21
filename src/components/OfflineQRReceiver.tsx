import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { validateOfflineMetadata } from '@/utils/offlineMetadata';
import { FountainQRReceiver } from './fountain_qr/FountainQRReceiver';

interface DetectedMetadata {
  name: string;
  size: number;
  type: string;
  sessionId: number;
  checksum: string;
  checksumAlg: string;
  totalSourceBlocks: number;
  blockSize: number;
  feedbackEnabled: boolean;
  partBasedMode?: boolean;
  partSize?: number;
}

// Read the metadata the Scan page passes in the navigation state, checked
// again here since the state can come from history or another caller.
function parseLocationMetadata(state: unknown): {
  metadata: DetectedMetadata | null;
  error: string | null;
} {
  const raw =
    typeof state === 'object' && state !== null && 'metadata' in state
      ? state.metadata
      : undefined;
  if (raw === undefined) {
    return { metadata: null, error: null };
  }

  const result = validateOfflineMetadata(raw);
  if ('invalidFields' in result) {
    const errorMsg = `Malformed metadata: missing or invalid ${result.invalidFields.join(', ')}`;
    console.warn('[OfflineQRReceiver]', errorMsg, raw);
    return { metadata: null, error: errorMsg };
  }

  const parsed = result.metadata;
  return {
    metadata: {
      name: parsed.fileName,
      size: parsed.fileSize,
      type: parsed.fileType,
      sessionId: parsed.sessionId,
      checksum: parsed.checksum,
      checksumAlg: parsed.checksumAlg,
      totalSourceBlocks: parsed.totalSourceBlocks,
      blockSize: parsed.blockSize,
      feedbackEnabled: parsed.feedbackEnabled,
      partBasedMode: parsed.partBasedMode,
      partSize: parsed.partSize,
    },
    error: null,
  };
}

export function OfflineQRReceiver() {
  const location = useLocation();
  const navigate = useNavigate();

  // Initialize metadata synchronously from location.state to avoid error flash
  const [{ detectedMetadata, metadataError }] = useState(() => {
    const { metadata, error } = parseLocationMetadata(location.state);
    return { detectedMetadata: metadata, metadataError: error };
  });

  // Error state - should not happen during normal flow
  if (!detectedMetadata) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-center text-red-600">Error</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <Alert variant="destructive">
            <AlertDescription>
              {metadataError ||
                'No metadata found. Please scan a metadata QR code first from the Scan page.'}
            </AlertDescription>
          </Alert>
          <Button onClick={() => navigate('/scan/camera')} className="w-full">
            Go to Scan Page
          </Button>
        </CardContent>
      </Card>
    );
  }

  // Show receiver component
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-center">🔁 Fountain Code Receiver</CardTitle>
        <p className="text-sm text-muted-foreground text-center">
          <span className="break-all">{detectedMetadata.name}</span> •{' '}
          <span className="whitespace-nowrap">
            {(detectedMetadata.size / 1024).toFixed(2)} KB
          </span>
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <Button
          onClick={() => navigate('/scan/camera')}
          variant="outline"
          size="sm"
          className="w-full"
        >
          ← Back to Scan
        </Button>

        <FountainQRReceiver initialMetadata={detectedMetadata} />
      </CardContent>
    </Card>
  );
}
