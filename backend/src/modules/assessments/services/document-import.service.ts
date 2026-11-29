import { BadRequestException, HttpException, HttpStatus, Injectable, OnModuleInit, Optional } from '@nestjs/common';
import { AcademicLevel, MediaKind, Prisma } from '@prisma/client';
import { PrismaService } from '../../../common/prisma/prisma.service.js';
import { DOCUMENT_IMPORT_QUEUE } from '../../../common/queues/queue.constants.js';
import { QueueService } from '../../../common/queues/queue.service.js';
import {
  assertCanViewAssessment,
  type AssessmentActor,
} from '../policies/assessment-access.policy.js';
import { assertSafeDocxZip, assertSafeUpload, detectSafeImageMime } from '../policies/media-upload.policy.js';
import {
  parseImportedDocument,
  type ExtractedImage,
  type ParsedDraftQuestion,
  type ParsedImportedSection,
} from '../policies/document-import.parser.js';
import { toTeacherAssessmentDto } from '../mappers/assessment.mapper.js';
import {
  extractDocx,
  persistMediaBytes,
  readTempImportFile,
  unlinkStoredFile,
  unlinkTempImportFile,
  writeTempImportFile,
} from './document-extract.js';
import type { ImportAssessmentDto } from '../dto/import.dto.js';
import { MAX_ASSESSMENT_QUESTIONS, type TeacherAssessmentDto } from '../assessments.types.js';

const QUESTIONS_ORDERED = { orderBy: { position: 'asc' as const } };
const MAX_IMPORT_IMAGES = 30;
const MAX_IMPORT_IMAGE_BYTES = 5 * 1024 * 1024;
const EXTRACT_TIMEOUT_MS = 15_000;
export const MAX_CONCURRENT_EXTRACTS = 2;
const DECORATION_IMAGE_MIMES = new Set(['image/x-emf', 'image/emf', 'image/x-wmf', 'image/wmf']);

export type ImportResult = {
  assessmentId: string;
  recognizedCount: number;
  needsReviewCount: number;
  summary: string;
};

export type DocumentExtractors = {
  extractDocx: (buffer: Buffer, timeoutMs?: number) => Promise<{ text: string; images: ExtractedImage[] }>;
  persistBytes: (bytes: Buffer, mime: string) => Promise<string>;
};

const defaultExtractors: DocumentExtractors = {
  extractDocx,
  persistBytes: persistMediaBytes,
};

interface DocumentExtractQueueJob {
  tempFilePath: string;
}

interface DocumentExtractQueueResult {
  text: string;
  images: Array<{ tempFilePath: string; mime: string }>;
}

@Injectable()
export class DocumentImportService implements OnModuleInit {
  extractors: DocumentExtractors = defaultExtractors;
  private activeExtracts = 0;

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly queueService?: QueueService,
  ) {}

  onModuleInit(): void {
    this.queueService?.registerRpcWorker<DocumentExtractQueueJob, DocumentExtractQueueResult>(
      DOCUMENT_IMPORT_QUEUE,
      async (job) => {
        const buf = await readTempImportFile(job.tempFilePath);
        const res = await this.runExtractInline(buf, defaultExtractors);
        const tempImages: Array<{ tempFilePath: string; mime: string }> = [];
        try {
          for (const img of res.images) {
            tempImages.push({ tempFilePath: await writeTempImportFile(img.bytes), mime: img.mime });
          }
          return { text: res.text, images: tempImages };
        } catch (err) {
          await Promise.all(tempImages.map((img) => unlinkTempImportFile(img.tempFilePath)));
          throw err;
        }
      },
      { concurrency: MAX_CONCURRENT_EXTRACTS },
    );
  }

  private async runExtractInline(
    buffer: Buffer,
    extractors: DocumentExtractors,
  ): Promise<{ text: string; images: ExtractedImage[] }> {
    try {
      await assertSafeDocxZip(buffer);
      return await withTimeout(
        extractors.extractDocx(buffer, EXTRACT_TIMEOUT_MS),
        EXTRACT_TIMEOUT_MS,
      );
    } catch (err) {
      rethrowImportError(err);
    }
  }

  async importFile(
    actorId: string,
    filename: string,
    buffer: Buffer,
    dto: ImportAssessmentDto,
  ): Promise<ImportResult> {
    if (!Object.values(AcademicLevel).includes(dto.level)) {
      throw new BadRequestException('Cấp độ đề thi không hợp lệ');
    }
    const ext = filename.split('.').pop()?.toLowerCase() ?? '';
    if (ext !== 'docx') {
      throw new BadRequestException('Chỉ hỗ trợ file Word (.docx) tối đa 20MB');
    }
    const { mime } = assertSafeUpload(buffer, filename);

    let extracted: { text: string; images: ExtractedImage[] };
    if (this.extractors === defaultExtractors && this.queueService?.isEnabled()) {
      const tempDocPath = await writeTempImportFile(buffer);
      const imageTempPaths: string[] = [];
      try {
        const queued = await this.queueService.enqueueRpc<DocumentExtractQueueJob, DocumentExtractQueueResult>(
          DOCUMENT_IMPORT_QUEUE,
          'extract-document',
          { tempFilePath: tempDocPath },
          EXTRACT_TIMEOUT_MS + 5_000,
        );
        for (const item of queued.images) imageTempPaths.push(item.tempFilePath);
        const images = await Promise.all(
          queued.images.map(async (item) => ({
            bytes: await readTempImportFile(item.tempFilePath),
            mime: item.mime,
          })),
        );
        extracted = { text: queued.text, images };
      } finally {
        await Promise.all([
          unlinkTempImportFile(tempDocPath),
          ...imageTempPaths.map((p) => unlinkTempImportFile(p)),
        ]);
      }
    } else {
      if (this.activeExtracts >= MAX_CONCURRENT_EXTRACTS) {
        throw new HttpException(
          'Hệ thống đang xử lý tối đa số lượng file đề cùng lúc, vui lòng thử lại sau ít giây',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }

      this.activeExtracts += 1;
      try {
        extracted = await this.runExtractInline(buffer, this.extractors);
      } finally {
        this.activeExtracts -= 1;
      }
    }
    if (!extracted.text.trim()) {
      throw new BadRequestException('Không nhận diện được câu hỏi nào');
    }

    const { sections, questions: parsed } = parseImportedDocument(extracted.text);
    if (parsed.length === 0) {
      throw new BadRequestException('Không nhận diện được câu hỏi nào');
    }
    if (parsed.length > MAX_ASSESSMENT_QUESTIONS) {
      throw new BadRequestException(`Đề vượt quá ${MAX_ASSESSMENT_QUESTIONS} câu`);
    }

    const validatedImages: Array<{ bytes: Buffer; mime: 'image/png' | 'image/jpeg' }> = [];
    for (const image of extracted.images.slice(0, MAX_IMPORT_IMAGES)) {
      if (image.bytes.byteLength === 0) continue;
      if (image.bytes.byteLength > MAX_IMPORT_IMAGE_BYTES) {
        throw new BadRequestException('Ảnh nhúng vượt quá 5MB');
      }
      const verifiedMime = detectSafeImageMime(image.bytes);
      if (!verifiedMime) {
        if (DECORATION_IMAGE_MIMES.has(image.mime.trim().toLowerCase())) continue;
        throw new BadRequestException('Ảnh nhúng trong file đề chỉ hỗ trợ định dạng PNG hoặc JPEG hợp lệ');
      }
      validatedImages.push({ bytes: image.bytes, mime: verifiedMime });
    }

    const title = (dto.title?.trim() || filename.replace(/\.[^.]+$/, '')).slice(0, 200);
    const storedKeys: string[] = [];
    try {
      const originalStorageKey = await this.extractors.persistBytes(buffer, mime);
      storedKeys.push(originalStorageKey);
      const images: Array<ExtractedImage & { storageKey: string }> = [];
      for (const image of validatedImages) {
        const storageKey = await this.extractors.persistBytes(image.bytes, image.mime);
        storedKeys.push(storageKey);
        images.push({ ...image, storageKey });
      }
      return await this.prisma.$transaction(
        (tx) =>
          this.persistDraft(tx, {
            actorId,
            title,
            type: dto.type,
            level: dto.level,
            originalFileName: filename,
            originalStorageKey,
            sections,
            questions: parsed,
            images,
          }),
        { timeout: 15_000 },
      );
    } catch (err) {
      await Promise.all(storedKeys.map((key) => unlinkStoredFile(key)));
      throw err;
    }
  }

  async getReview(
    id: string,
    actor: AssessmentActor,
  ): Promise<TeacherAssessmentDto & { recognizedCount: number; needsReviewCount: number; summary: string }> {
    const row = await this.prisma.assessment.findUnique({
      where: { id },
      include: {
        sections: { orderBy: { position: 'asc' }, include: { mediaAsset: { select: { kind: true } } } },
        questions: QUESTIONS_ORDERED,
        createdBy: { select: { fullName: true } },
      },
    });
    assertCanViewAssessment(actor, row);
    const dto = toTeacherAssessmentDto(row);
    const needsReviewCount = (dto.questions ?? []).filter((q) => q.needsReview).length;
    return {
      ...dto,
      recognizedCount: dto.questionCount,
      needsReviewCount,
      summary: `Nhận diện ${dto.questionCount} câu; ${needsReviewCount} câu cần kiểm tra`,
    };
  }

  private async persistDraft(
    tx: Prisma.TransactionClient,
    input: {
      actorId: string;
      title: string;
      type: ImportAssessmentDto['type'];
      level: AcademicLevel;
      originalFileName: string;
      originalStorageKey: string;
      sections: ParsedImportedSection[];
      questions: ParsedDraftQuestion[];
      images: Array<ExtractedImage & { storageKey: string }>;
    },
  ): Promise<ImportResult> {
    const assessment = await tx.assessment.create({
      data: {
        title: input.title,
        type: input.type,
        level: input.level,
        createdById: input.actorId,
        originalFileName: input.originalFileName,
        originalStorageKey: input.originalStorageKey,
      },
    });

    const sectionIds: string[] = [];
    for (let i = 0; i < input.sections.length; i += 1) {
      const s = input.sections[i]!;
      const createdSection = await tx.assessmentSection.create({
        data: {
          assessmentId: assessment.id,
          position: i + 1,
          title: s.title.slice(0, 200),
          instructions: s.instructions,
        },
      });
      sectionIds.push(createdSection.id);
    }

    await tx.question.createMany({
      data: input.questions.map((q, i) => ({
        assessmentId: assessment.id,
        sectionId: q.sectionIndex !== undefined ? (sectionIds[q.sectionIndex] ?? null) : null,
        type: q.type,
        position: i + 1,
        prompt: q.prompt.slice(0, 5000),
        payload: q.payload as Prisma.InputJsonValue,
        points: q.points,
        needsReview: q.needsReview,
      })),
    });

    for (const image of input.images) {
      await tx.mediaAsset.create({
        data: {
          kind: MediaKind.IMAGE,
          mime: image.mime,
          sizeBytes: image.bytes.byteLength,
          storageKey: image.storageKey,
          assessmentId: assessment.id,
        },
      });
    }

    const needsReviewCount = input.questions.filter((q) => q.needsReview).length;
    return {
      assessmentId: assessment.id,
      recognizedCount: input.questions.length,
      needsReviewCount,
      summary: `Nhận diện ${input.questions.length} câu; ${needsReviewCount} câu cần kiểm tra`,
    };
  }
}

function rethrowImportError(err: unknown): never {
  if (err instanceof HttpException) throw err;
  throw new BadRequestException('Không đọc được file đề');
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new BadRequestException('File quá phức tạp, vượt thời gian xử lý')), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
