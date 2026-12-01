import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { AssessmentStatus, MediaKind, QuestionType, Role } from '@prisma/client';
import { SectionCrudService } from './section-crud.service.js';

function createPrismaMock() {
  const tx = {
    $queryRaw: vi.fn().mockResolvedValue(undefined),
    assessment: { findUnique: vi.fn() },
    mediaAsset: { findUnique: vi.fn() },
    assessmentSection: {
      aggregate: vi.fn(),
      create: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      delete: vi.fn(),
    },
    question: { findMany: vi.fn().mockResolvedValue([]), update: vi.fn(), updateMany: vi.fn() },
  };
  const prisma = {
    $transaction: vi.fn((fn: (client: typeof tx) => unknown) => fn(tx)),
  };
  return { prisma, tx };
}

describe('SectionCrudService', () => {
  const teacherActor = { id: 'teacher-1', roles: [Role.TEACHER] };
  const assessmentDraft = {
    id: 'assess-1',
    createdById: 'teacher-1',
    status: AssessmentStatus.DRAFT,
    isLocked: false,
  };

  it('creates a section with optional AUDIO media and maxListens', async () => {
    const { prisma, tx } = createPrismaMock();
    tx.assessment.findUnique.mockResolvedValue(assessmentDraft);
    tx.mediaAsset.findUnique.mockResolvedValue({
      id: 'media-1',
      assessmentId: 'assess-1',
      kind: MediaKind.AUDIO,
    });
    tx.assessmentSection.aggregate.mockResolvedValue({ _max: { position: 1 } });
    tx.assessmentSection.create.mockResolvedValue({
      id: 'sec-2',
      assessmentId: 'assess-1',
      position: 2,
      title: 'Bài 2: Nghe',
      instructions: 'Nghe và chọn đáp án đúng',
      mediaAssetId: 'media-1',
      maxListens: 2,
      mediaAsset: { kind: MediaKind.AUDIO },
    });

    const service = new SectionCrudService(prisma as never);
    const created = await service.create(
      'assess-1',
      { title: '  Bài 2: Nghe ', instructions: ' Nghe và chọn đáp án đúng ', mediaAssetId: 'media-1', maxListens: 2 },
      teacherActor,
    );

    expect(created).toEqual({
      id: 'sec-2',
      position: 2,
      title: 'Bài 2: Nghe',
      instructions: 'Nghe và chọn đáp án đúng',
      mediaAssetId: 'media-1',
      mediaKind: MediaKind.AUDIO,
      maxListens: 2,
    });
  });

  it('rejects maxListens when attached media is not AUDIO or missing', async () => {
    const { prisma, tx } = createPrismaMock();
    tx.assessment.findUnique.mockResolvedValue(assessmentDraft);
    tx.mediaAsset.findUnique.mockResolvedValue({
      id: 'img-1',
      assessmentId: 'assess-1',
      kind: MediaKind.IMAGE,
    });
    const service = new SectionCrudService(prisma as never);

    await expect(
      service.create('assess-1', { title: 'Bài 1', mediaAssetId: 'img-1', maxListens: 2 }, teacherActor),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects mutations when assessment is PUBLISHED / locked', async () => {
    const { prisma, tx } = createPrismaMock();
    tx.assessment.findUnique.mockResolvedValue({
      ...assessmentDraft,
      status: AssessmentStatus.PUBLISHED,
      isLocked: true,
    });
    const service = new SectionCrudService(prisma as never);

    await expect(
      service.create('assess-1', { title: 'Bài 1' }, teacherActor),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('ungroups child questions and shifts subsequent sections on remove', async () => {
    const { prisma, tx } = createPrismaMock();
    tx.assessment.findUnique.mockResolvedValue(assessmentDraft);
    tx.assessmentSection.findUnique.mockResolvedValue({
      id: 'sec-1',
      assessmentId: 'assess-1',
      position: 1,
    });
    const service = new SectionCrudService(prisma as never);

    await service.remove('assess-1', 'sec-1', teacherActor);

    expect(tx.question.updateMany).toHaveBeenCalledWith({
      where: { assessmentId: 'assess-1', sectionId: 'sec-1' },
      data: { sectionId: null },
    });
    expect(tx.assessmentSection.delete).toHaveBeenCalledWith({ where: { id: 'sec-1' } });
    expect(tx.assessmentSection.updateMany).toHaveBeenCalledTimes(2);
  });

  it('throws NotFoundException when updating section from another assessment', async () => {
    const { prisma, tx } = createPrismaMock();
    tx.assessment.findUnique.mockResolvedValue(assessmentDraft);
    tx.assessmentSection.findUnique.mockResolvedValue({
      id: 'sec-other',
      assessmentId: 'other-assess',
      position: 1,
    });
    const service = new SectionCrudService(prisma as never);

    await expect(
      service.update('assess-1', 'sec-other', { title: 'Updated' }, teacherActor),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('clears maxListens automatically when mediaAssetId is removed', async () => {
    const { prisma, tx } = createPrismaMock();
    tx.assessment.findUnique.mockResolvedValue(assessmentDraft);
    tx.assessmentSection.findUnique.mockResolvedValue({
      id: 'sec-1',
      assessmentId: 'assess-1',
      position: 1,
      title: 'Bài 1',
      instructions: null,
      mediaAssetId: 'audio-1',
      maxListens: 2,
      mediaAsset: { kind: MediaKind.AUDIO },
    });
    tx.assessmentSection.update.mockResolvedValue({
      id: 'sec-1',
      assessmentId: 'assess-1',
      position: 1,
      title: 'Bài 1',
      instructions: null,
      mediaAssetId: null,
      maxListens: null,
      mediaAsset: null,
    });
    const service = new SectionCrudService(prisma as never);

    const updated = await service.update('assess-1', 'sec-1', { mediaAssetId: null }, teacherActor);
    expect(updated.maxListens).toBeNull();
    expect(tx.assessmentSection.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ mediaAssetId: null, maxListens: null }),
      }),
    );
  });

  it('reorders sections, validates duplicates/mismatches, and rejects empty titles', async () => {
    const { prisma, tx } = createPrismaMock();
    tx.assessment.findUnique.mockResolvedValue(assessmentDraft);
    const service = new SectionCrudService(prisma as never);

    await expect(
      service.create('assess-1', { title: '   ' }, teacherActor),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      service.reorder('assess-1', { sectionIds: ['s1', 's1'] }, teacherActor),
    ).rejects.toBeInstanceOf(BadRequestException);

    tx.assessmentSection.findMany.mockResolvedValueOnce([{ id: 's1' }, { id: 's2' }]);
    await expect(
      service.reorder('assess-1', { sectionIds: ['s1', 's3'] }, teacherActor),
    ).rejects.toBeInstanceOf(NotFoundException);

    tx.assessmentSection.findMany
      .mockResolvedValueOnce([{ id: 's1' }, { id: 's2' }])
      .mockResolvedValueOnce([
        { id: 's2', position: 1, title: 'Bài 2', instructions: null, mediaAssetId: null, maxListens: null, mediaAsset: null },
        { id: 's1', position: 2, title: 'Bài 1', instructions: null, mediaAssetId: null, maxListens: null, mediaAsset: null },
      ]);
    const reordered = await service.reorder('assess-1', { sectionIds: ['s2', 's1'] }, teacherActor);
    expect(reordered.map((s) => s.id)).toEqual(['s2', 's1']);

    tx.mediaAsset.findUnique.mockResolvedValueOnce({ id: 'm-other', assessmentId: 'assess-2', kind: MediaKind.AUDIO });
    await expect(
      service.create('assess-1', { title: 'Bài 3', mediaAssetId: 'm-other' }, teacherActor),
    ).rejects.toBeInstanceOf(BadRequestException);

    tx.assessmentSection.findUnique.mockResolvedValueOnce({
      id: 'sec-1',
      assessmentId: 'assess-1',
      position: 1,
      title: 'Bài 1',
      instructions: null,
      mediaAssetId: null,
      maxListens: null,
      mediaAsset: null,
    });
    await expect(
      service.update('assess-1', 'sec-1', { maxListens: 3 }, teacherActor),
    ).rejects.toBeInstanceOf(BadRequestException);

    tx.assessmentSection.findUnique.mockResolvedValueOnce({
      id: 'sec-1',
      assessmentId: 'assess-1',
      position: 1,
      title: 'Bài 1',
      instructions: 'Old',
      mediaAssetId: null,
      maxListens: null,
      mediaAsset: null,
    });
    tx.assessmentSection.update.mockResolvedValueOnce({
      id: 'sec-1',
      assessmentId: 'assess-1',
      position: 1,
      title: 'Bài mới',
      instructions: null,
      mediaAssetId: null,
      maxListens: null,
      mediaAsset: null,
    });
    const renamed = await service.update(
      'assess-1',
      'sec-1',
      { title: ' Bài mới ', instructions: '   ' },
      teacherActor,
    );
    expect(renamed).toMatchObject({ title: 'Bài mới', instructions: null });

    tx.assessmentSection.findUnique.mockResolvedValueOnce({
      id: 'sec-1',
      assessmentId: 'assess-1',
      position: 1,
      title: 'Bài 1',
      instructions: null,
      mediaAssetId: null,
      maxListens: null,
      mediaAsset: null,
    });
    await expect(
      service.update('assess-1', 'sec-1', { title: '   ' }, teacherActor),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('auto-clears needsReview for complete LISTENING children when attaching AUDIO and restores when removing', async () => {
    const { prisma, tx } = createPrismaMock();
    tx.assessment.findUnique.mockResolvedValue(assessmentDraft);
    tx.assessmentSection.findUnique.mockResolvedValue({
      id: 'sec-1',
      assessmentId: 'assess-1',
      position: 1,
      title: 'Bài 1',
      instructions: null,
      mediaAssetId: null,
      maxListens: null,
      mediaAsset: null,
    });
    tx.mediaAsset.findUnique.mockResolvedValue({
      id: 'audio-1',
      assessmentId: 'assess-1',
      kind: MediaKind.AUDIO,
    });
    tx.assessmentSection.update.mockResolvedValue({
      id: 'sec-1',
      assessmentId: 'assess-1',
      position: 1,
      title: 'Bài 1',
      instructions: null,
      mediaAssetId: 'audio-1',
      maxListens: null,
      mediaAsset: { kind: MediaKind.AUDIO },
    });
    tx.question.findMany.mockResolvedValue([
      {
        id: 'q-ok',
        type: QuestionType.LISTENING,
        prompt: 'Nghe câu 1',
        points: 1,
        needsReview: true,
        payload: {
          options: [
            { id: 'a', text: 'A' },
            { id: 'b', text: 'B' },
          ],
          correctOptionIds: ['a'],
        },
      },
      {
        id: 'q-missing-answer',
        type: QuestionType.LISTENING,
        prompt: 'Nghe câu 2',
        points: 1,
        needsReview: true,
        payload: {
          options: [
            { id: 'a', text: 'A' },
            { id: 'b', text: 'B' },
          ],
          correctOptionIds: [],
        },
      },
    ]);

    const service = new SectionCrudService(prisma as never);
    await service.update('assess-1', 'sec-1', { mediaAssetId: 'audio-1' }, teacherActor);

    expect(tx.question.updateMany).toHaveBeenCalledWith({
      where: { assessmentId: 'assess-1', id: { in: ['q-ok'] } },
      data: { needsReview: false },
    });

    tx.question.updateMany.mockClear();
    tx.assessmentSection.findUnique.mockResolvedValueOnce({
      id: 'sec-1',
      assessmentId: 'assess-1',
      position: 1,
      title: 'Bài 1',
      instructions: null,
      mediaAssetId: 'audio-1',
      maxListens: null,
      mediaAsset: { kind: MediaKind.AUDIO },
    });
    tx.assessmentSection.update.mockResolvedValueOnce({
      id: 'sec-1',
      assessmentId: 'assess-1',
      position: 1,
      title: 'Bài 1',
      instructions: null,
      mediaAssetId: null,
      maxListens: null,
      mediaAsset: null,
    });
    tx.question.findMany.mockResolvedValueOnce([
      { id: 'q-ok', type: QuestionType.LISTENING, payload: { options: [] } },
      { id: 'q-own', type: QuestionType.LISTENING, payload: { mediaId: 'audio-own' } },
    ]);

    await service.update('assess-1', 'sec-1', { mediaAssetId: null }, teacherActor);
    expect(tx.question.updateMany).toHaveBeenCalledWith({
      where: { assessmentId: 'assess-1', id: { in: ['q-ok'] } },
      data: { needsReview: true },
    });
  });
});
