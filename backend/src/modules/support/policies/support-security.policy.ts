import { BadRequestException } from '@nestjs/common';
import { detectSafeImageMime } from '../../assessments/policies/media-upload.policy.js';
import { persistMediaBytes, unlinkStoredFile } from '../../assessments/services/document-extract.js';

export const MAX_IMAGES_PER_MESSAGE = 4;
export const MAX_SUPPORT_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_ATTACHMENTS_PER_TICKET = 30;
export const MAX_MESSAGES_PER_TICKET = 200;
export const MAX_OPEN_TICKETS_PER_SENDER = 10;

export interface UploadedSupportFile {
  originalname?: string;
  buffer?: Buffer;
}

export interface ValidatedSupportImage {
  buffer: Buffer;
  mime: 'image/png' | 'image/jpeg';
  sizeBytes: number;
}

export interface PersistedSupportImage {
  storageKey: string;
  mime: 'image/png' | 'image/jpeg';
  sizeBytes: number;
}

/**
 * Validates uploaded support images strictly via magic bytes (PNG/JPEG only,
 * rejecting SVG/HTML/spoofed files) and enforces count and size bounds.
 */
export function validateSupportImageFiles(
  files?: ReadonlyArray<UploadedSupportFile>,
): ValidatedSupportImage[] {
  if (!files || files.length === 0) return [];
  if (files.length > MAX_IMAGES_PER_MESSAGE) {
    throw new BadRequestException(`Mỗi lần chỉ được đính kèm tối đa ${MAX_IMAGES_PER_MESSAGE} ảnh`);
  }

  const validated: ValidatedSupportImage[] = [];
  for (const file of files) {
    const buf = file?.buffer;
    if (!buf || buf.byteLength === 0) {
      throw new BadRequestException('Tệp ảnh đính kèm không được rỗng');
    }
    if (buf.byteLength > MAX_SUPPORT_IMAGE_BYTES) {
      throw new BadRequestException('Mỗi ảnh đính kèm không được vượt quá 5MB');
    }
    const mime = detectSafeImageMime(buf);
    if (!mime) {
      throw new BadRequestException('Chỉ hỗ trợ ảnh định dạng PNG hoặc JPEG hợp lệ');
    }
    validated.push({ buffer: buf, mime, sizeBytes: buf.byteLength });
  }
  return validated;
}

export async function persistSupportImages(
  images: ReadonlyArray<ValidatedSupportImage>,
): Promise<PersistedSupportImage[]> {
  const persisted: PersistedSupportImage[] = [];
  try {
    for (const img of images) {
      const storageKey = await persistMediaBytes(img.buffer, img.mime);
      persisted.push({ storageKey, mime: img.mime, sizeBytes: img.sizeBytes });
    }
    return persisted;
  } catch (err) {
    await cleanupSupportStorageKeys(persisted.map((item) => item.storageKey));
    throw err;
  }
}

export async function cleanupSupportStorageKeys(keys: ReadonlyArray<string>): Promise<void> {
  await Promise.all(keys.map((key) => unlinkStoredFile(key)));
}
