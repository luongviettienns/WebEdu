import { AcademicLevel, ClassStatus, EnrollmentStatus, Role, SessionStatus, SubmissionStatus } from '@prisma/client';
import * as classLifecycleUtil from '../../classes/policies/class-session-lifecycle.util.js';
import * as timezoneUtil from '../../../common/utils/timezone.util.js';
import { TeacherOverviewService } from './teacher-overview.service.js';

describe('TeacherOverviewService', () => {
  const teacherActor = { id: 'teacher-1', roles: [Role.TEACHER] };

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('scopes overview strictly to actor.id and aggregates KPIs, actionItems and sessions', async () => {
    vi.spyOn(timezoneUtil, 'resolveVnToday').mockReturnValue(new Date('2026-11-29T00:00:00.000Z'));
    vi.spyOn(classLifecycleUtil, 'getCompletedSessionsCountMap').mockResolvedValue(
      new Map([['cls-1', 4]]),
    );

    const prisma = {
      class: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'cls-1',
            code: 'HSK2-K26',
            level: AcademicLevel.HSK2,
            status: ClassStatus.ACTIVE,
            totalSessions: 20,
            teacher: { fullName: 'Cô Lan' },
          },
        ]),
      },
      lessonSession: {
        findMany: vi
          .fn()
          // 1st call: windowSessions (today .. +5d)
          .mockResolvedValueOnce([
            {
              id: 'ses-today',
              classId: 'cls-1',
              sessionNumber: 5,
              sessionDate: new Date('2026-11-29T00:00:00.000Z'),
              startTime: '19:00',
              endTime: '20:30',
              status: SessionStatus.SCHEDULED,
              isMakeup: false,
              class: { code: 'HSK2-K26', level: AcademicLevel.HSK2, teacher: { fullName: 'Cô Lan' } },
            },
            {
              id: 'ses-next',
              classId: 'cls-1',
              sessionNumber: 6,
              sessionDate: new Date('2026-12-01T00:00:00.000Z'),
              startTime: '19:00',
              endTime: '20:30',
              status: SessionStatus.SCHEDULED,
              isMakeup: false,
              class: { code: 'HSK2-K26', level: AcademicLevel.HSK2, teacher: { fullName: 'Cô Lan' } },
            },
          ])
          // 2nd call: missedSessions
          .mockResolvedValueOnce([
            {
              id: 'ses-missed',
              classId: 'cls-1',
              sessionNumber: 4,
              sessionDate: new Date('2026-11-27T00:00:00.000Z'),
              startTime: '19:00',
              endTime: '20:30',
              class: { code: 'HSK2-K26' },
            },
          ])
          // 3rd call: upcomingClassSessions
          .mockResolvedValueOnce([
            {
              id: 'ses-today',
              classId: 'cls-1',
              sessionNumber: 5,
              sessionDate: new Date('2026-11-29T00:00:00.000Z'),
              startTime: '19:00',
              endTime: '20:30',
              status: SessionStatus.SCHEDULED,
              isMakeup: false,
            },
          ]),
        count: vi.fn().mockResolvedValue(7),
      },
      submission: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'sub-1',
            studentId: 'stu-1',
            classAssignmentId: 'ca-1',
            submittedAt: new Date('2026-11-28T10:00:00.000Z'),
            classAssignment: {
              id: 'ca-1',
              classId: 'cls-1',
              dueAt: new Date('2026-11-28T23:59:00.000Z'),
              class: { code: 'HSK2-K26' },
              assessment: { title: 'BTVN Bài 3' },
            },
          },
          {
            id: 'sub-2',
            studentId: 'stu-2',
            classAssignmentId: 'ca-1',
            submittedAt: new Date('2026-11-28T11:00:00.000Z'),
            classAssignment: {
              id: 'ca-1',
              classId: 'cls-1',
              dueAt: new Date('2026-11-28T23:59:00.000Z'),
              class: { code: 'HSK2-K26' },
              assessment: { title: 'BTVN Bài 3' },
            },
          },
          {
            id: 'sub-dropped',
            studentId: 'stu-dropped',
            classAssignmentId: 'ca-1',
            submittedAt: new Date('2026-11-28T12:00:00.000Z'),
            classAssignment: {
              id: 'ca-1',
              classId: 'cls-1',
              dueAt: new Date('2026-11-28T23:59:00.000Z'),
              class: { code: 'HSK2-K26' },
              assessment: { title: 'BTVN Bài 3' },
            },
          },
        ]),
      },
      enrollment: {
        findMany: vi.fn().mockResolvedValue([
          { classId: 'cls-1', studentId: 'stu-1', status: EnrollmentStatus.ACTIVE },
          { classId: 'cls-1', studentId: 'stu-2', status: EnrollmentStatus.ACTIVE },
        ]),
      },
    };

    const service = new TeacherOverviewService(prisma as never);
    const result = await service.getOverview({ id: teacherActor.id, roles: [Role.ADMIN, Role.TEACHER] } as never);

    expect(prisma.class.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ teacherId: 'teacher-1' }),
      }),
    );
    expect(result.kpis).toEqual({
      todaySessionsCount: 1,
      missedAttendanceCount: 1,
      pendingGradingCount: 2,
      completedSessionsThisMonth: 7,
    });
    expect(result.classes).toHaveLength(1);
    expect(result.classes[0]).toMatchObject({
      classCode: 'HSK2-K26',
      enrolledCount: 2,
      completedSessionsCount: 4,
      progressPercent: 20,
      missedAttendanceCount: 1,
      pendingGradingCount: 2,
    });
    expect(result.actionItems).toEqual([
      expect.objectContaining({
        kind: 'PENDING_GRADING',
        href: '/teacher/assignments/ca-1/grading',
        count: 2,
      }),
      expect.objectContaining({
        kind: 'MISSED_ATTENDANCE',
        href: '/teacher/classes/cls-1',
        count: 1,
      }),
    ]);
    expect(result.todaySessions).toHaveLength(1);
    expect(result.upcomingSessions).toHaveLength(1);
    expect(result.upcomingSessions[0]?.status).toBe(SessionStatus.SCHEDULED);
    expect(SubmissionStatus.SUBMITTED_WAITING).toBeDefined();
  });

  it('handles teacher with zero active classes and zero pending work', async () => {
    vi.spyOn(timezoneUtil, 'resolveVnToday').mockReturnValue(new Date('2026-11-29T00:00:00.000Z'));
    const prisma = {
      class: { findMany: vi.fn().mockResolvedValue([]) },
      lessonSession: { findMany: vi.fn().mockResolvedValue([]), count: vi.fn().mockResolvedValue(0) },
      submission: { findMany: vi.fn().mockResolvedValue([]) },
      enrollment: { findMany: vi.fn().mockResolvedValue([]) },
    };
    const service = new TeacherOverviewService(prisma as never);
    const result = await service.getOverview(teacherActor as never);
    expect(result.classes).toEqual([]);
    expect(result.actionItems).toEqual([]);
    expect(result.kpis).toEqual({
      todaySessionsCount: 0,
      missedAttendanceCount: 0,
      pendingGradingCount: 0,
      completedSessionsThisMonth: 0,
    });
  });
});
