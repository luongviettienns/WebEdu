import { Injectable } from '@nestjs/common';
import {
  ClassStatus,
  EnrollmentStatus,
  SessionStatus,
  SubmissionStatus,
} from '@prisma/client';
import { getAcademicLevelLabel } from '../../../common/academic/academic-level.util.js';
import type { AuthenticatedUser } from '../../../common/auth/auth.types.js';
import { PrismaService } from '../../../common/prisma/prisma.service.js';
import { formatIsoDateUtc, resolveVnToday } from '../../../common/utils/timezone.util.js';
import { syncDueUpcomingClassesToActive } from '../../classes/policies/class-schedule.util.js';
import { getCompletedSessionsCountMap } from '../../classes/policies/class-session-lifecycle.util.js';
import {
  findNextScheduledFromList,
  groupByKey,
  toAdminOverviewSessionDto,
} from '../mappers/progress.mapper.js';
import { computeSessionProgressStats } from '../policies/grade-calculation.policy.js';
import type {
  TeacherOverviewActionItemDto,
  TeacherOverviewClassRowDto,
  TeacherOverviewResponseDto,
} from '../progress.types.js';

const ACTIVE_CLASS_STATUSES = [ClassStatus.ACTIVE, ClassStatus.UPCOMING];
const PENDING_GRADING_STATUSES = [
  SubmissionStatus.SUBMITTED_WAITING,
  SubmissionStatus.AUTO_GRADED_PENDING_REVIEW,
];

@Injectable()
export class TeacherOverviewService {
  constructor(private readonly prisma: PrismaService) {}

  async getOverview(actor: AuthenticatedUser): Promise<TeacherOverviewResponseDto> {
    await syncDueUpcomingClassesToActive(this.prisma);
    const todayVn = resolveVnToday();
    const todayIso = formatIsoDateUtc(todayVn);
    const plus5DaysVn = new Date(todayVn.getTime() + 5 * 86_400_000);
    const minus30DaysVn = new Date(todayVn.getTime() - 30 * 86_400_000);
    const monthStart = new Date(Date.UTC(todayVn.getUTCFullYear(), todayVn.getUTCMonth(), 1));
    const monthEnd = new Date(Date.UTC(todayVn.getUTCFullYear(), todayVn.getUTCMonth() + 1, 0));

    const [
      activeClasses,
      windowSessions,
      missedSessions,
      completedSessionsThisMonth,
      pendingSubmissions,
    ] = await Promise.all([
      this.prisma.class.findMany({
        where: { teacherId: actor.id, status: { in: ACTIVE_CLASS_STATUSES } },
        orderBy: [{ status: 'asc' }, { startDate: 'desc' }, { code: 'asc' }],
        select: {
          id: true,
          code: true,
          level: true,
          status: true,
          totalSessions: true,
          teacher: { select: { fullName: true } },
        },
      }),
      this.prisma.lessonSession.findMany({
        where: {
          sessionDate: { gte: todayVn, lte: plus5DaysVn },
          status: { not: SessionStatus.CANCELLED },
          class: { teacherId: actor.id, status: { in: ACTIVE_CLASS_STATUSES } },
        },
        orderBy: [{ sessionDate: 'asc' }, { startTime: 'asc' }, { createdAt: 'asc' }],
        select: {
          id: true,
          classId: true,
          sessionNumber: true,
          sessionDate: true,
          startTime: true,
          endTime: true,
          status: true,
          isMakeup: true,
          class: {
            select: { code: true, level: true, teacher: { select: { fullName: true } } },
          },
        },
      }),
      this.prisma.lessonSession.findMany({
        where: {
          sessionDate: { lt: todayVn, gte: minus30DaysVn },
          status: SessionStatus.SCHEDULED,
          class: { teacherId: actor.id, status: { in: ACTIVE_CLASS_STATUSES } },
        },
        orderBy: [{ sessionDate: 'desc' }, { startTime: 'asc' }],
        select: {
          id: true,
          classId: true,
          sessionNumber: true,
          sessionDate: true,
          startTime: true,
          endTime: true,
          class: { select: { code: true } },
        },
      }),
      this.prisma.lessonSession.count({
        where: {
          sessionDate: { gte: monthStart, lte: monthEnd },
          status: SessionStatus.COMPLETED,
          class: { teacherId: actor.id },
        },
      }),
      this.prisma.submission.findMany({
        where: {
          status: { in: PENDING_GRADING_STATUSES },
          classAssignment: {
            class: { teacherId: actor.id, status: { in: ACTIVE_CLASS_STATUSES } },
          },
        },
        select: {
          id: true,
          studentId: true,
          classAssignmentId: true,
          submittedAt: true,
          classAssignment: {
            select: {
              id: true,
              classId: true,
              dueAt: true,
              class: { select: { code: true } },
              assessment: { select: { title: true } },
            },
          },
        },
      }),
    ]);

    const classIds = activeClasses.map((c) => c.id);
    const [completedCountMap, upcomingClassSessions, enrollments] =
      classIds.length > 0
        ? await Promise.all([
            getCompletedSessionsCountMap(this.prisma, classIds),
            this.prisma.lessonSession.findMany({
              where: {
                classId: { in: classIds },
                status: SessionStatus.SCHEDULED,
                sessionDate: { gte: todayVn },
              },
              orderBy: [{ sessionDate: 'asc' }, { startTime: 'asc' }, { createdAt: 'asc' }],
              distinct: ['classId'],
              select: {
                id: true,
                classId: true,
                sessionNumber: true,
                sessionDate: true,
                startTime: true,
                endTime: true,
                status: true,
                isMakeup: true,
              },
            }),
            this.prisma.enrollment.findMany({
              where: {
                classId: { in: classIds },
                status: { in: [EnrollmentStatus.ACTIVE, EnrollmentStatus.COMPLETED] },
              },
              select: { classId: true, studentId: true, status: true },
            }),
          ])
        : [new Map<string, number>(), [], []];

    const sessionsByClass = groupByKey(upcomingClassSessions, (s) => s.classId);
    const enrollmentCountByClass = new Map<string, number>();
    const eligiblePendingKeys = new Set<string>();
    for (const e of enrollments) {
      eligiblePendingKeys.add(`${e.classId}:${e.studentId}`);
      if (e.status === EnrollmentStatus.ACTIVE) {
        enrollmentCountByClass.set(e.classId, (enrollmentCountByClass.get(e.classId) ?? 0) + 1);
      }
    }

    const missedCountByClass = new Map<string, number>();
    for (const m of missedSessions) {
      missedCountByClass.set(m.classId, (missedCountByClass.get(m.classId) ?? 0) + 1);
    }

    const pendingCountByClass = new Map<string, number>();
    const pendingByAssignment = new Map<
      string,
      {
        assignmentId: string;
        classId: string;
        classCode: string;
        title: string;
        dateIso: string;
        count: number;
      }
    >();
    for (const sub of pendingSubmissions) {
      const ca = sub.classAssignment;
      if (!eligiblePendingKeys.has(`${ca.classId}:${sub.studentId}`)) continue;
      pendingCountByClass.set(ca.classId, (pendingCountByClass.get(ca.classId) ?? 0) + 1);
      const existing = pendingByAssignment.get(ca.id);
      if (existing) {
        existing.count += 1;
      } else {
        pendingByAssignment.set(ca.id, {
          assignmentId: ca.id,
          classId: ca.classId,
          classCode: ca.class.code,
          title: ca.assessment.title,
          dateIso: formatIsoDateUtc(resolveVnToday(ca.dueAt)),
          count: 1,
        });
      }
    }

    const classes: TeacherOverviewClassRowDto[] = activeClasses.map((cls) => {
      const completedSessionsCount = completedCountMap.get(cls.id) ?? 0;
      const stats = computeSessionProgressStats(cls.totalSessions, completedSessionsCount);
      return {
        classId: cls.id,
        classCode: cls.code,
        level: cls.level,
        levelLabel: getAcademicLevelLabel(cls.level),
        status: cls.status,
        enrolledCount: enrollmentCountByClass.get(cls.id) ?? 0,
        completedSessionsCount,
        totalSessions: cls.totalSessions,
        remainingSessionsCount: stats.remainingSessionsCount,
        progressPercent: stats.progressPercent,
        missedAttendanceCount: missedCountByClass.get(cls.id) ?? 0,
        pendingGradingCount: pendingCountByClass.get(cls.id) ?? 0,
        nextSession: findNextScheduledFromList(sessionsByClass.get(cls.id) ?? []),
      };
    });

    const missedItems: TeacherOverviewActionItemDto[] = missedSessions.map((m) => {
      const dateIso = formatIsoDateUtc(m.sessionDate);
      return {
        id: `missed-${m.id}`,
        kind: 'MISSED_ATTENDANCE',
        classId: m.classId,
        classCode: m.class.code,
        title: m.sessionNumber ? `Buổi ${m.sessionNumber} chưa điểm danh` : 'Buổi bổ sung chưa điểm danh',
        subtitle: `${dateIso.split('-').reverse().join('/')} · ${m.startTime}–${m.endTime}`,
        href: `/teacher/classes/${m.classId}`,
        dateIso,
        count: 1,
      };
    });

    const gradingItems: TeacherOverviewActionItemDto[] = [...pendingByAssignment.values()].map(
      (g) => ({
        id: `grade-${g.assignmentId}`,
        kind: 'PENDING_GRADING',
        classId: g.classId,
        classCode: g.classCode,
        title: g.title,
        subtitle: `${g.count} bài chờ chấm`,
        href: `/teacher/assignments/${g.assignmentId}/grading`,
        dateIso: g.dateIso,
        count: g.count,
      }),
    );

    const actionItems = [...missedItems, ...gradingItems]
      .sort((a, b) => b.dateIso.localeCompare(a.dateIso))
      .slice(0, 12);

    const todayMs = todayVn.getTime();
    const todaySessions = windowSessions
      .filter((s) => s.sessionDate.getTime() === todayMs)
      .map(toAdminOverviewSessionDto);
    const upcomingSessions = windowSessions
      .filter((s) => s.sessionDate.getTime() > todayMs && s.status === SessionStatus.SCHEDULED)
      .map(toAdminOverviewSessionDto);

    return {
      todayDate: todayIso,
      kpis: {
        todaySessionsCount: todaySessions.length,
        missedAttendanceCount: missedSessions.length,
        pendingGradingCount: classes.reduce((sum, c) => sum + c.pendingGradingCount, 0),
        completedSessionsThisMonth,
      },
      classes,
      actionItems,
      todaySessions,
      upcomingSessions,
    };
  }
}
