import type { PrismaService } from '../../../common/prisma/prisma.service.js';
import { roundGradeTotal } from '../../grading/policies/answer-normalizer.policy.js';

/** Aggregates total question points per assessment in PostgreSQL via groupBy without fetching rows. */
export async function getAssessmentMaxScoresMap(
  prisma: PrismaService,
  assessmentIds: ReadonlyArray<string>,
): Promise<Map<string, number>> {
  const uniqueIds = [...new Set(assessmentIds.filter(Boolean))];
  const map = new Map<string, number>();
  if (uniqueIds.length === 0) return map;

  const rows = await prisma.question.groupBy({
    by: ['assessmentId'],
    where: { assessmentId: { in: uniqueIds } },
    _sum: { points: true },
  });
  for (const row of rows) {
    map.set(row.assessmentId, roundGradeTotal(Number(row._sum.points ?? 0)));
  }
  return map;
}
