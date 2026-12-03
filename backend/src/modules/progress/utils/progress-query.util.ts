import { Prisma } from '@prisma/client';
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

/** Aggregates average attendance % per class in PostgreSQL without loading record rows into Node RAM. */
export async function getClassAttendanceRateMap(
  prisma: PrismaService,
  classIds: ReadonlyArray<string>,
): Promise<Map<string, number>> {
  const uniqueIds = [...new Set(classIds.filter(Boolean))];
  const map = new Map<string, number>();
  if (uniqueIds.length === 0) return map;

  const rows = await prisma.$queryRaw<
    Array<{ classId: string; presentCount: number; markedCount: number }>
  >`
    SELECT
      ar.class_id AS "classId",
      COUNT(*) FILTER (WHERE ar.status = 'PRESENT'::"AttendanceStatus")::int AS "presentCount",
      COUNT(*)::int AS "markedCount"
    FROM "attendance_records" ar
    JOIN "lesson_sessions" s ON s.id = ar.session_id
    WHERE ar.class_id IN (${Prisma.join(uniqueIds)})
      AND s.status = 'COMPLETED'::"SessionStatus"
      AND EXISTS (
        SELECT 1 FROM "enrollments" e
        WHERE e.class_id = ar.class_id
          AND e.student_id = ar.student_id
          AND e.enrolled_date <= s.session_date
          AND (e.left_date IS NULL OR e.left_date >= s.session_date)
      )
    GROUP BY ar.class_id
  `;

  for (const row of rows) {
    const marked = Number(row.markedCount ?? 0);
    const present = Number(row.presentCount ?? 0);
    if (marked > 0) {
      map.set(row.classId, Math.round((present / marked) * 100));
    }
  }
  return map;
}
