import { Prisma } from '@prisma/client';
import { collectPayloadMediaIds, remapPayloadMediaIds } from '../policies/payload-media.util.js';

export const FULL_ASSESSMENT_INCLUDE = {
  sections: { orderBy: { position: 'asc' as const }, include: { mediaAsset: { select: { kind: true } } } },
  questions: { orderBy: { position: 'asc' as const } },
  createdBy: { select: { fullName: true } },
  _count: { select: { classAssignments: true } },
} as const;

export async function deleteOrphanAssessmentMediaTx(
  tx: Prisma.TransactionClient,
  assessmentId: string,
  questions: ReadonlyArray<{ payload: unknown }>,
  sections: ReadonlyArray<{ mediaAssetId: string | null }>,
): Promise<string[]> {
  const referencedIds = collectAssessmentMediaIds(questions, sections);
  const orphanWhere: Prisma.MediaAssetWhereInput = referencedIds.length > 0
    ? { assessmentId, id: { notIn: referencedIds } }
    : { assessmentId };
  const orphans = await tx.mediaAsset.findMany({ where: orphanWhere, select: { id: true, storageKey: true } });
  if (orphans.length > 0) {
    await tx.mediaAsset.deleteMany({ where: { id: { in: orphans.map((m) => m.id) } } });
  }
  return orphans.map((m) => m.storageKey).filter(Boolean);
}

export interface ClonedAssetEntry {
  asset: { id: string; kind: Prisma.MediaAssetCreateManyInput['kind']; mime: string; sizeBytes: number };
  destKey: string;
}

export function collectAssessmentMediaIds(
  questions: ReadonlyArray<{ payload: unknown }>,
  sections: ReadonlyArray<{ mediaAssetId: string | null }>,
): string[] {
  const ids = new Set<string>();
  for (const q of questions) {
    for (const id of collectPayloadMediaIds(q.payload)) ids.add(id);
  }
  for (const s of sections) {
    if (s.mediaAssetId) ids.add(s.mediaAssetId);
  }
  return [...ids];
}

export async function cloneAssessmentChildrenTx(
  tx: Prisma.TransactionClient,
  copyId: string,
  clonedAssets: ReadonlyArray<ClonedAssetEntry>,
  sections: ReadonlyArray<{
    id: string;
    position: number;
    title: string;
    instructions: string | null;
    mediaAssetId: string | null;
    maxListens: number | null;
  }>,
  questions: ReadonlyArray<{
    sectionId: string | null;
    type: Prisma.QuestionCreateManyInput['type'];
    prompt: string;
    payload: unknown;
    points: number;
    needsReview: boolean;
  }>,
): Promise<void> {
  const idMap = new Map<string, string>();
  for (const { asset, destKey } of clonedAssets) {
    const created = await tx.mediaAsset.create({
      data: {
        kind: asset.kind,
        mime: asset.mime,
        sizeBytes: asset.sizeBytes,
        storageKey: destKey,
        assessmentId: copyId,
      },
    });
    idMap.set(asset.id, created.id);
  }

  const sectionIdMap = new Map<string, string>();
  for (let i = 0; i < sections.length; i += 1) {
    const s = sections[i]!;
    const createdSection = await tx.assessmentSection.create({
      data: {
        assessmentId: copyId,
        position: i + 1,
        title: s.title,
        instructions: s.instructions,
        mediaAssetId: s.mediaAssetId ? (idMap.get(s.mediaAssetId) ?? null) : null,
        maxListens: s.maxListens,
      },
    });
    sectionIdMap.set(s.id, createdSection.id);
  }

  if (questions.length > 0) {
    await tx.question.createMany({
      data: questions.map((q, i) => ({
        assessmentId: copyId,
        sectionId: q.sectionId ? (sectionIdMap.get(q.sectionId) ?? null) : null,
        type: q.type,
        position: i + 1,
        prompt: q.prompt,
        payload: remapPayloadMediaIds(q.payload, idMap) as Prisma.InputJsonValue,
        points: q.points,
        needsReview: q.needsReview,
      })),
    });
  }
}
