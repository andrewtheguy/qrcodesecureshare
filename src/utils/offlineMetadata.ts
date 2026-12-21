import { OFFLINE_METADATA_MAGIC } from '@/constants';

/** What a file transfer's metadata QR holds after `OFFLINE_METADATA_MAGIC`. */
export interface OfflineMetadata {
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
  /** Set when feedback is on: the file is sent in parts of `partSize` bytes. */
  partBasedMode?: boolean;
  partSize?: number;
}

const isNonEmptyString = (value: unknown) =>
  typeof value === 'string' && value.length > 0;
const isCount = (value: unknown) =>
  Number.isInteger(value) && Number(value) >= 0;
const isPositiveInteger = (value: unknown) =>
  Number.isInteger(value) && Number(value) > 0;

/** The check for each field, given the whole record for fields that depend on another. */
const FIELD_CHECKS: Record<
  keyof OfflineMetadata,
  (value: unknown, record: Record<string, unknown>) => boolean
> = {
  type: (value) => value === 'METADATA',
  mode: (value) => value === 'fountain',
  version: (value) => value === 1,
  sessionId: (value) => Number.isInteger(value),
  fileName: isNonEmptyString,
  fileType: isNonEmptyString,
  fileSize: isCount,
  timestamp: (value) => Number.isFinite(value),
  // The sender's count, which the decoder needs to know when it is done.
  totalSourceBlocks: (value, record) =>
    isCount(value) &&
    isPositiveInteger(record.blockSize) &&
    isCount(record.fileSize) &&
    value === Math.ceil(Number(record.fileSize) / Number(record.blockSize)),
  blockSize: isPositiveInteger,
  chunkSize: isPositiveInteger,
  checksumAlg: (value) => value === 'crc32',
  // CRC32 as 8 hex digits, which the decoder compares with the file's own.
  checksum: (value) =>
    typeof value === 'string' && /^[0-9a-f]{8}$/i.test(value),
  feedbackEnabled: (value) => typeof value === 'boolean',
  partBasedMode: (value) => value === undefined || typeof value === 'boolean',
  // The receiver divides by it in part-based mode, so there it is required.
  partSize: (value, record) =>
    record.partBasedMode === true
      ? isPositiveInteger(value)
      : value === undefined || isPositiveInteger(value),
};

/**
 * Checks metadata from a QR code or a page's navigation state against the
 * protocol. Returns the names of the fields that are missing or wrong, or the
 * metadata when every field passes.
 */
export function validateOfflineMetadata(
  value: unknown,
): { metadata: OfflineMetadata } | { invalidFields: string[] } {
  if (typeof value !== 'object' || value === null) {
    return { invalidFields: ['metadata'] };
  }
  const record = value as Record<string, unknown>;
  const invalidFields = Object.entries(FIELD_CHECKS)
    .filter(([field, check]) => !check(record[field], record))
    .map(([field]) => field);
  return invalidFields.length > 0
    ? { invalidFields }
    : { metadata: value as OfflineMetadata };
}

/**
 * Reads a scanned QR code's text as transfer metadata. Null when it is not
 * metadata, or is metadata that fails `validateOfflineMetadata`.
 */
export function parseOfflineMetadataText(text: string): OfflineMetadata | null {
  if (!text.startsWith(OFFLINE_METADATA_MAGIC)) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.substring(OFFLINE_METADATA_MAGIC.length));
  } catch (error) {
    console.error('Invalid offline metadata in QR code:', error);
    return null;
  }
  const result = validateOfflineMetadata(parsed);
  if ('invalidFields' in result) {
    console.error('Invalid offline metadata fields:', result.invalidFields);
    return null;
  }
  return result.metadata;
}
