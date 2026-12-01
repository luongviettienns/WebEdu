import { BadRequestException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { MediaKind, Prisma, QuestionType } from '@prisma/client';
import { PrismaService } from '../../../common/prisma/prisma.service.js';
import type { TeacherAssessmentSectionDto } from '../assessments.types.js';
import type { CreateSectionDto, ReorderSectionsDto, UpdateSectionDto } from '../dto/sections.dto.js';
import { toTeacherSectionDto } from '../mappers/assessment.mapper.js';
import { assertEditableAssessment, type AssessmentActor } from '../policies/assessment-access.policy.js';
import { QuestionSchemaPolicy } from '../policies/question-schema.policy.js';

const SECTION_INCLUDE = { mediaAsset: { select: { kind: true } } } as const;

@Injectable()
export class SectionCrudService {
  private readonly schemaPolicy: QuestionSchemaPolicy;

  constructor(
    private readonly prisma: PrismaService,
    @Optional() schemaPolicy?: QuestionSchemaPolicy,
  ) {
    this.schemaPolicy = schemaPolicy ?? new QuestionSchemaPolicy();
  }

  async create(
    assessmentId: string,
    dto: CreateSectionDto,
    actor: AssessmentActor,
  ): Promise<TeacherAssessmentSectionDto> {
    const title = dto.title.trim();
    if (!title) {
      throw new BadRequestException('Tên bài / phần không được để trống');
    }
    const instructions = dto.instructions?.trim() ? dto.instructions.trim() : null;

    return this.prisma.$transaction(async (tx) => {
      await this.lockEditable(tx, assessmentId, actor);
      const media = dto.mediaAssetId
        ? await this.loadOwnedMedia(tx, assessmentId, dto.mediaAssetId)
        : null;
      if (dto.maxListens != null && media?.kind !== MediaKind.AUDIO) {
        throw new BadRequestException('Chỉ thiết lập số lượt nghe tối đa cho file audio');
      }

      const maxRow = await tx.assessmentSection.aggregate({
        where: { assessmentId },
        _max: { position: true },
      });
      const created = await tx.assessmentSection.create({
        data: {
          assessmentId,
          position: (maxRow._max.position ?? 0) + 1,
          title,
          instructions,
          mediaAssetId: dto.mediaAssetId ?? null,
          maxListens: dto.maxListens ?? null,
        },
        include: SECTION_INCLUDE,
      });
      return toTeacherSectionDto(created);
    });
  }

  async update(
    assessmentId: string,
    sectionId: string,
    dto: UpdateSectionDto,
    actor: AssessmentActor,
  ): Promise<TeacherAssessmentSectionDto> {
    return this.prisma.$transaction(async (tx) => {
      await this.lockEditable(tx, assessmentId, actor);
      const existing = await tx.assessmentSection.findUnique({
        where: { id: sectionId },
        include: SECTION_INCLUDE,
      });
      if (!existing || existing.assessmentId !== assessmentId) {
        throw new NotFoundException('Không tìm thấy bài / phần');
      }

      const nextTitle =
        dto.title !== undefined ? dto.title.trim() : undefined;
      if (nextTitle !== undefined && !nextTitle) {
        throw new BadRequestException('Tên bài / phần không được để trống');
      }
      const nextInstructions =
        dto.instructions !== undefined
          ? dto.instructions?.trim()
            ? dto.instructions.trim()
            : null
          : undefined;

      const nextMediaAssetId =
        dto.mediaAssetId !== undefined ? dto.mediaAssetId : existing.mediaAssetId;
      const media = nextMediaAssetId
        ? await this.loadOwnedMedia(tx, assessmentId, nextMediaAssetId)
        : null;

      let nextMaxListens: number | null | undefined;
      if (dto.maxListens !== undefined) {
        if (dto.maxListens !== null && media?.kind !== MediaKind.AUDIO) {
          throw new BadRequestException('Chỉ thiết lập số lượt nghe tối đa cho file audio');
        }
        nextMaxListens = dto.maxListens;
      } else if (dto.mediaAssetId !== undefined && media?.kind !== MediaKind.AUDIO) {
        nextMaxListens = null;
      }

      const updated = await tx.assessmentSection.update({
        where: { id: sectionId },
        data: {
          ...(nextTitle !== undefined ? { title: nextTitle } : {}),
          ...(nextInstructions !== undefined ? { instructions: nextInstructions } : {}),
          ...(dto.mediaAssetId !== undefined ? { mediaAssetId: dto.mediaAssetId } : {}),
          ...(nextMaxListens !== undefined ? { maxListens: nextMaxListens } : {}),
        },
        include: SECTION_INCLUDE,
      });

      const wasAudio = Boolean(existing.mediaAssetId && existing.mediaAsset?.kind === MediaKind.AUDIO);
      const isAudio = Boolean(nextMediaAssetId && media?.kind === MediaKind.AUDIO);
      if (wasAudio !== isAudio) {
        await this.syncListeningChildrenReview(tx, assessmentId, sectionId, isAudio);
      }

      return toTeacherSectionDto(updated);
    });
  }

  async remove(assessmentId: string, sectionId: string, actor: AssessmentActor): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await this.lockEditable(tx, assessmentId, actor);
      const existing = await tx.assessmentSection.findUnique({
        where: { id: sectionId },
        include: SECTION_INCLUDE,
      });
      if (!existing || existing.assessmentId !== assessmentId) {
        throw new NotFoundException('Không tìm thấy bài / phần');
      }
      if (existing.mediaAssetId && existing.mediaAsset?.kind === MediaKind.AUDIO) {
        await this.syncListeningChildrenReview(tx, assessmentId, sectionId, false);
      }
      await tx.question.updateMany({
        where: { assessmentId, sectionId },
        data: { sectionId: null },
      });
      await tx.assessmentSection.delete({ where: { id: sectionId } });
      await tx.assessmentSection.updateMany({
        where: { assessmentId, position: { gt: existing.position } },
        data: { position: { increment: 10000 } },
      });
      await tx.assessmentSection.updateMany({
        where: { assessmentId, position: { gt: existing.position + 10000 } },
        data: { position: { decrement: 10001 } },
      });
    });
  }

  async reorder(
    assessmentId: string,
    dto: ReorderSectionsDto,
    actor: AssessmentActor,
  ): Promise<TeacherAssessmentSectionDto[]> {
    if (new Set(dto.sectionIds).size !== dto.sectionIds.length) {
      throw new BadRequestException('Danh sách bài / phần không được chứa id trùng lặp');
    }
    return this.prisma.$transaction(async (tx) => {
      await this.lockEditable(tx, assessmentId, actor);
      const existing = await tx.assessmentSection.findMany({ where: { assessmentId } });
      const ids = new Set(existing.map((s) => s.id));
      if (dto.sectionIds.length !== existing.length || dto.sectionIds.some((id) => !ids.has(id))) {
        throw new NotFoundException('Danh sách bài / phần không khớp với đề');
      }
      await tx.assessmentSection.updateMany({
        where: { assessmentId },
        data: { position: { increment: 10000 } },
      });
      for (let i = 0; i < dto.sectionIds.length; i += 1) {
        await tx.assessmentSection.update({
          where: { id: dto.sectionIds[i]! },
          data: { position: i + 1 },
        });
      }
      const rows = await tx.assessmentSection.findMany({
        where: { assessmentId },
        orderBy: { position: 'asc' },
        include: SECTION_INCLUDE,
      });
      return rows.map(toTeacherSectionDto);
    });
  }

  private async lockEditable(
    tx: Prisma.TransactionClient,
    assessmentId: string,
    actor: AssessmentActor,
  ) {
    await tx.$queryRaw`SELECT id FROM "assessments" WHERE id = ${assessmentId} FOR UPDATE`;
    const assessment = await tx.assessment.findUnique({ where: { id: assessmentId } });
    assertEditableAssessment(actor, assessment);
  }

  private async loadOwnedMedia(
    tx: Prisma.TransactionClient,
    assessmentId: string,
    mediaAssetId: string,
  ): Promise<{ id: string; kind: MediaKind }> {
    const asset = await tx.mediaAsset.findUnique({
      where: { id: mediaAssetId },
      select: { id: true, assessmentId: true, kind: true },
    });
    if (!asset || asset.assessmentId !== assessmentId) {
      throw new BadRequestException('mediaId không thuộc đề này');
    }
    return { id: asset.id, kind: asset.kind };
  }

  private async syncListeningChildrenReview(
    tx: Prisma.TransactionClient,
    assessmentId: string,
    sectionId: string,
    hasSectionAudio: boolean,
  ): Promise<void> {
    const children = await tx.question.findMany({
      where: { assessmentId, sectionId, type: QuestionType.LISTENING },
      select: { id: true, type: true, prompt: true, points: true, payload: true, needsReview: true },
    });
    const targetIds = children
      .filter((c) =>
        hasSectionAudio
          ? c.needsReview && this.schemaPolicy.canClearListeningReviewWithSectionAudio(c)
          : c.needsReview !== true && !this.schemaPolicy.hasOwnMediaId(c.payload),
      )
      .map((c) => c.id);
    if (targetIds.length > 0) {
      await tx.question.updateMany({
        where: { assessmentId, id: { in: targetIds } },
        data: { needsReview: !hasSectionAudio },
      });
    }
  }
}
