import { Injectable, NotFoundException, StreamableFile } from '@nestjs/common';
import { PrismaService } from '../../../common/prisma/prisma.service.js';
import { collectPayloadMediaIds } from '../policies/payload-media.util.js';
import { mimeFromFilename, openStoredFileStream } from './document-extract.js';

@Injectable()
export class AssessmentMediaAccessService {
  constructor(private readonly prisma: PrismaService) {}

  /** Verifies a media asset belongs to the target assessment without reading file bytes from disk. */
  async verifyAssetForAssessment(
    assessmentId: string,
    mediaId: string,
  ): Promise<{ id: string; storageKey: string; mime: string }> {
    const asset = await this.prisma.mediaAsset.findUnique({ where: { id: mediaId } });
    if (!asset) throw new NotFoundException('Không tìm thấy file đính kèm');
    if (asset.assessmentId && asset.assessmentId !== assessmentId) {
      throw new NotFoundException('Không tìm thấy file đính kèm');
    }
    if (!asset.assessmentId) {
      const [questions, sectionMatch] = await Promise.all([
        this.prisma.question.findMany({
          where: { assessmentId },
          select: { payload: true },
        }),
        this.prisma.assessmentSection?.findFirst
          ? this.prisma.assessmentSection.findFirst({
              where: { assessmentId, mediaAssetId: mediaId },
              select: { id: true },
            })
          : Promise.resolve(null),
      ]);
      if (!sectionMatch && !questions.some((q) => collectPayloadMediaIds(q.payload).includes(mediaId))) {
        throw new NotFoundException('Không tìm thấy file đính kèm');
      }
    }
    return { id: asset.id, storageKey: asset.storageKey, mime: asset.mime };
  }

  /** Streams a media asset after verifying it belongs to the target assessment (directly or via legacy question payload). */
  async streamVerifiedAsset(assessmentId: string, mediaId: string): Promise<StreamableFile> {
    const asset = await this.verifyAssetForAssessment(assessmentId, mediaId);
    return this.streamStoredFile(
      asset.storageKey,
      asset.storageKey.split('/').pop() ?? 'media',
      false,
      asset.mime,
    );
  }

  /** Streams a stored media or original document key from disk without buffering the full file in RAM. */
  async streamStoredFile(
    storageKey: string,
    filename: string,
    asDownload: boolean,
    mimeOverride?: string,
  ): Promise<StreamableFile> {
    const opened = await openStoredFileStream(storageKey);
    if (!opened) throw new NotFoundException('Không tìm thấy file đính kèm');
    const safe = filename.replace(/[\r\n"]/g, '_');
    const ascii = safe.replace(/[^\x20-\x7E]/g, '_');
    const kind = asDownload ? 'attachment' : 'inline';
    return new StreamableFile(opened.stream, {
      type: mimeOverride || mimeFromFilename(filename),
      length: opened.size,
      disposition: `${kind}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(safe)}`,
    });
  }
}
