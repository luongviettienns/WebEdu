import { createReadStream, type ReadStream } from 'node:fs';
import { copyFile, mkdir, readFile, stat, unlink, writeFile } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { Worker } from 'node:worker_threads';
import { BadRequestException } from '@nestjs/common';
import type { ExtractedImage } from '../policies/document-import.parser.js';

export type ExtractedDocument = { text: string; images: ExtractedImage[] };

const MAX_IMPORT_IMAGES = 30;
const MAX_IMPORT_IMAGE_BYTES = 5 * 1024 * 1024;
const DEFAULT_EXTRACT_TIMEOUT_MS = 15_000;

type WorkerExtractResult =
  | { ok: true; text: string; images: Array<{ mime: string; bytes: Uint8Array }> }
  | { ok: false; badRequest?: string; error?: string };

const EXTRACT_WORKER_SCRIPT = `
import { parentPort, workerData } from 'node:worker_threads';

function htmlToPlainText(html) {
  return html
    .replace(/<img\\b[^>]*>/gi, '\\n')
    .replace(/<(?:br|\\/p|\\/div|\\/li|\\/h[1-6])\\s*\\/?>/gi, '\\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&');
}

(async () => {
  const mammothMod = await import(workerData.mammothUrl);
  const mammoth = mammothMod.default ?? mammothMod;
  let imageCount = 0;
  let imageBadRequest = null;
  const images = [];
  const result = await mammoth.convertToHtml(
    { buffer: Buffer.from(workerData.buffer) },
    {
      convertImage: mammoth.images.imgElement(async (image) => {
        if (imageBadRequest) return { src: '' };
        imageCount += 1;
        if (imageCount > workerData.maxImportImages) return { src: '' };
        const rawBuffer = await image.read();
        if (rawBuffer.byteLength > workerData.maxImportImageBytes) {
          imageBadRequest = 'Ảnh nhúng vượt quá 5MB';
          return { src: '' };
        }
        images.push({
          mime: image.contentType || 'application/octet-stream',
          bytes: new Uint8Array(rawBuffer),
        });
        return { src: '' };
      }),
    },
  );
  if (imageBadRequest) {
    parentPort.postMessage({ ok: false, badRequest: imageBadRequest });
    return;
  }
  const transfer = images.map((img) => img.bytes.buffer);
  parentPort.postMessage({ ok: true, text: htmlToPlainText(result.value ?? ''), images }, transfer);
})().catch((err) => {
  const message = err instanceof Error ? err.message : String(err);
  parentPort.postMessage({ ok: false, error: message });
});
`;

function runDocxExtractInWorker(
  buffer: Buffer,
  timeoutMs = DEFAULT_EXTRACT_TIMEOUT_MS,
): Promise<ExtractedDocument> {
  if (timeoutMs <= 0) {
    return Promise.reject(new BadRequestException('File quá phức tạp, vượt thời gian xử lý'));
  }

  const inputCopy = new Uint8Array(buffer);
  const worker = new Worker(EXTRACT_WORKER_SCRIPT, {
    eval: true,
    transferList: [inputCopy.buffer],
    workerData: {
      buffer: inputCopy,
      mammothUrl: import.meta.resolve('mammoth'),
      maxImportImages: MAX_IMPORT_IMAGES,
      maxImportImageBytes: MAX_IMPORT_IMAGE_BYTES,
    },
  });

  const corruptMsg = 'File Word bị hỏng hoặc không đọc được';

  return new Promise<ExtractedDocument>((resolve, reject) => {
    let settled = false;
    const stopAndRun = (afterTerminate: () => void): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      void worker
        .terminate()
        .catch(() => undefined)
        .then(afterTerminate);
    };

    const timer = setTimeout(() => {
      stopAndRun(() => {
        reject(new BadRequestException('File quá phức tạp, vượt thời gian xử lý'));
      });
    }, timeoutMs);

    worker.on('message', (msg: WorkerExtractResult) => {
      stopAndRun(() => {
        if (!msg.ok) {
          reject(new BadRequestException(msg.badRequest ?? corruptMsg));
          return;
        }
        resolve({
          text: msg.text,
          images: msg.images.map((img) => ({
            mime: img.mime,
            bytes: Buffer.from(img.bytes),
          })),
        });
      });
    });

    worker.on('error', () => {
      stopAndRun(() => reject(new BadRequestException(corruptMsg)));
    });

    worker.on('exit', () => {
      stopAndRun(() => reject(new BadRequestException(corruptMsg)));
    });
  });
}

export async function extractDocx(
  buffer: Buffer,
  timeoutMs = DEFAULT_EXTRACT_TIMEOUT_MS,
): Promise<ExtractedDocument> {
  return runDocxExtractInWorker(buffer, timeoutMs);
}

const MIME_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'audio/mpeg': 'mp3',
  'audio/wav': 'wav',
  'audio/mp4': 'm4a',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
};

/** shortcut: local disk (UPLOAD_DIR or cwd/uploads/media), replace with object storage when deploying */
function mediaRoot(): string {
  const configured = process.env.UPLOAD_DIR?.trim();
  return configured || join(process.cwd(), 'uploads', 'media');
}

function resolveStoredPath(storageKey: string): string | null {
  if (!storageKey.startsWith('uploads/media/') || storageKey.includes('..')) return null;
  const name = basename(storageKey);
  if (!name || name === '.' || name === '..') return null;
  return join(mediaRoot(), name);
}

export async function persistMediaBytes(bytes: Buffer, mime: string): Promise<string> {
  const id = randomUUID();
  const ext = MIME_EXT[mime] ?? 'bin';
  const name = `${id}.${ext}`;
  await mkdir(mediaRoot(), { recursive: true });
  await writeFile(join(mediaRoot(), name), bytes);
  return `uploads/media/${name}`;
}

export async function readStoredFile(storageKey: string): Promise<Buffer | null> {
  const path = resolveStoredPath(storageKey);
  if (!path) return null;
  try {
    return await readFile(path);
  } catch {
    return null;
  }
}

export async function openStoredFileStream(
  storageKey: string,
): Promise<{ stream: ReadStream; size: number } | null> {
  const path = resolveStoredPath(storageKey);
  if (!path) return null;
  try {
    const info = await stat(path);
    if (!info.isFile()) return null;
    return { stream: createReadStream(path), size: info.size };
  } catch {
    return null;
  }
}

export async function writeTempImportFile(bytes: Buffer): Promise<string> {
  await mkdir(mediaRoot(), { recursive: true });
  const target = join(mediaRoot(), `tmp-import-${randomUUID()}.bin`);
  await writeFile(target, bytes);
  return target;
}

export async function readTempImportFile(filePath: string): Promise<Buffer> {
  const name = basename(filePath);
  if (!name.startsWith('tmp-import-') || filePath.includes('..') || join(mediaRoot(), name) !== filePath) {
    throw new BadRequestException('Đường dẫn tệp tạm không hợp lệ');
  }
  return readFile(filePath);
}

export async function unlinkTempImportFile(filePath: string): Promise<void> {
  const name = basename(filePath);
  if (!name.startsWith('tmp-import-') || filePath.includes('..') || join(mediaRoot(), name) !== filePath) return;
  try {
    await unlink(filePath);
  } catch {
    return;
  }
}

export async function copyStoredFile(storageKey: string): Promise<string | null> {
  const src = resolveStoredPath(storageKey);
  if (!src) return null;
  try {
    const ext = extname(src).replace(/^\./, '') || 'bin';
    const destKey = `uploads/media/${randomUUID()}.${ext}`;
    const dest = resolveStoredPath(destKey);
    if (!dest) return null;
    await mkdir(mediaRoot(), { recursive: true });
    await copyFile(src, dest);
    return destKey;
  } catch {
    return null;
  }
}

export async function unlinkStoredFile(storageKey: string): Promise<void> {
  const path = resolveStoredPath(storageKey);
  if (!path) return;
  try {
    await unlink(path);
  } catch {
    return;
  }
}

export async function cloneAssessmentFiles<T extends { id: string; storageKey: string }>(
  originalStorageKey: string | null,
  assets: T[],
): Promise<{
  copiedKeys: string[];
  originalKey: string | null;
  clonedAssets: Array<{ asset: T; destKey: string }>;
}> {
  const copiedKeys: string[] = [];
  const originalKey = originalStorageKey ? await copyStoredFile(originalStorageKey) : null;
  if (originalKey) copiedKeys.push(originalKey);
  const clonedAssets: Array<{ asset: T; destKey: string }> = [];
  for (const asset of assets) {
    const destKey = await copyStoredFile(asset.storageKey);
    if (!destKey) continue;
    copiedKeys.push(destKey);
    clonedAssets.push({ asset, destKey });
  }
  return { copiedKeys, originalKey, clonedAssets };
}

const EXT_MIME: Record<string, string> = {
  ...Object.fromEntries(Object.entries(MIME_EXT).map(([mime, ext]) => [ext, mime])),
  jpeg: 'image/jpeg',
};

export function mimeFromFilename(filename: string): string {
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  return EXT_MIME[ext] ?? 'application/octet-stream';
}
