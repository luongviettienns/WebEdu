import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ClassStatus, EnrollmentStatus, Prisma, Role, SessionStatus, UserStatus } from '@prisma/client';
import { PrismaService } from '../../../common/prisma/prisma.service.js';
import { writeAuditLog } from '../../../common/audit/audit-log.util.js';
import { resolveVnCalendarDateForDb } from '../../../common/utils/timezone.util.js';
import { syncTeacherActiveClassesCount } from '../../../common/policies/teacher-invariants.policy.js';
import type { AuthenticatedUser } from '../../../common/auth/auth.types.js';
import { assertEffectiveDateNotInFuture, resolveOpenClassStatus } from '../policies/class-schedule.util.js';
import {
  cancelScheduledSessionsOnCompleteInTx,
  restoreAutoCancelledSessionsOnReopenInTx,
} from '../policies/class-session-lifecycle.util.js';
import type { CompleteClassDto, ReopenClassDto } from '../dto/classes.dto.js';
import type { ClassDetailDto } from '../classes.types.js';
import { SessionGeneratorService } from '../../schedules/services/session-generator.service.js';
import { CLASS_REOPEN_WINDOW_MS } from './class-access.service.js';
import { ClassQueryService } from './class-query.service.js';


@Injectable()
export class ClassLifecycleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly queryService: ClassQueryService,
    @Optional() private readonly sessionGenerator?: SessionGeneratorService,
  ) {}

  async completeClass(
    actor: AuthenticatedUser,
    classId: string,
    dto: CompleteClassDto,
  ): Promise<ClassDetailDto> {
    const actualEndDate = resolveVnCalendarDateForDb(dto.actualEndDate);
    if (!actualEndDate) {
      throw new BadRequestException('Ngày kết thúc thực tế không hợp lệ');
    }
    assertEffectiveDateNotInFuture(actualEndDate, 'Ngày kết thúc thực tế');

    await this.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM "classes" WHERE id = ${classId} FOR UPDATE`;

      const targetClass = await tx.class.findUnique({ where: { id: classId } });
      if (!targetClass) throw new NotFoundException('Không tìm thấy lớp học');

      if (
        targetClass.status === ClassStatus.COMPLETED ||
        targetClass.status === ClassStatus.ARCHIVED
      ) {
        throw new BadRequestException('Lớp học đã ở trạng thái kết thúc hoặc lưu trữ');
      }

      if (actualEndDate.getTime() < targetClass.startDate.getTime()) {
        throw new BadRequestException(
          'Ngày kết thúc thực tế không được nhỏ hơn ngày khai giảng',
        );
      }

      const activeEnrollments = await tx.enrollment.findMany({
        where: { classId, status: EnrollmentStatus.ACTIVE },
        select: { studentId: true, enrolledDate: true },
      });
      const [latestCompletedSession, openTeacherAssignment] = await Promise.all([
        tx.lessonSession.findFirst({
          where: { classId, status: SessionStatus.COMPLETED },
          orderBy: { sessionDate: 'desc' },
          select: { sessionDate: true },
        }),
        tx.classTeacherAssignment.findFirst({
          where: { classId, assignedTo: null },
          orderBy: { assignedFrom: 'desc' },
          select: { assignedFrom: true },
        }),
      ]);
      if (
        activeEnrollments.some(({ enrolledDate }) => enrolledDate > actualEndDate) ||
        (latestCompletedSession && latestCompletedSession.sessionDate > actualEndDate) ||
        (openTeacherAssignment && openTeacherAssignment.assignedFrom > actualEndDate)
      ) {
        throw new BadRequestException('Ngày kết thúc không được trước buổi đã hoàn thành, ngày ghi danh hoặc ngày bàn giao giáo viên');
      }

      const sortedStudentIds = Array.from(
        new Set(activeEnrollments.map((e) => e.studentId)),
      ).sort((a, b) => a.localeCompare(b));

      const userIdsToLock = Array.from(
        new Set([targetClass.teacherId, ...sortedStudentIds]),
      ).sort((a, b) => a.localeCompare(b));

      await tx.$queryRaw`SELECT id FROM "users" WHERE id IN (${Prisma.join(userIdsToLock)}) ORDER BY id ASC FOR UPDATE`;

      await tx.enrollment.updateMany({
        where: { classId, status: EnrollmentStatus.ACTIVE },
        data: { status: EnrollmentStatus.COMPLETED, leftDate: actualEndDate },
      });

      if (sortedStudentIds.length > 0) {
        await tx.studentProfile.updateMany({
          where: { userId: { in: sortedStudentIds } },
          data: { currentClassId: null, assignedClass: null, enrolledAt: null },
        });

        const students = await tx.user.findMany({
          where: { id: { in: sortedStudentIds } },
          select: { id: true, roles: true },
        });

        const pureStudentIds = students
          .filter((s) => s.roles.length === 1 && s.roles[0] === Role.STUDENT)
          .map((s) => s.id);

        if (pureStudentIds.length > 0) {
          await tx.user.updateMany({
            where: { id: { in: pureStudentIds }, status: UserStatus.ACTIVE },
            data: { status: UserStatus.PENDING_CLASS },
          });
        }
      }

      await tx.classTeacherAssignment.updateMany({
        where: { classId, assignedTo: null },
        data: { assignedTo: actualEndDate },
      });

      const closedReason = dto.reason?.trim() || 'Hoàn thành khóa học';
      await tx.class.update({
        where: { id: classId },
        data: {
          status: ClassStatus.COMPLETED,
          actualEndDate,
          closedReason,
          closedAt: new Date(),
        },
      });

      await syncTeacherActiveClassesCount(tx, targetClass.teacherId);
      const autoCancelledSessionsCount =
        await cancelScheduledSessionsOnCompleteInTx(tx, classId, actor);

      await writeAuditLog(tx, actor, {
        action: 'CLASS_COMPLETED',
        targetType: 'Class',
        targetId: classId,
        metadata: {
          classCode: targetClass.code,
          actualEndDate: actualEndDate.toISOString(),
          completedStudentsCount: sortedStudentIds.length,
          autoCancelledSessionsCount,
          reason: dto.reason?.trim() ?? null,
        },
      });
    }, { timeout: 15000, maxWait: 5000 });

    return this.queryService.getClassById(actor, classId, {
      includeInactiveEnrollments: true,
    });
  }

  async reopenClass(
    actor: AuthenticatedUser,
    classId: string,
    dto?: ReopenClassDto,
    now: Date = new Date(),
  ): Promise<ClassDetailDto> {
    const reopenSummary = await this.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM "classes" WHERE id = ${classId} FOR UPDATE`;

      const targetClass = await tx.class.findUnique({
        where: { id: classId },
        include: { teacher: true },
      });
      if (!targetClass) throw new NotFoundException('Không tìm thấy lớp học');

      if (
        targetClass.status !== ClassStatus.COMPLETED &&
        targetClass.status !== ClassStatus.ARCHIVED
      ) {
        throw new BadRequestException(
          'Chỉ có thể mở lại lớp học đã kết thúc hoặc lưu trữ',
        );
      }

      if (
        !targetClass.closedAt ||
        now.getTime() - targetClass.closedAt.getTime() > CLASS_REOPEN_WINDOW_MS
      ) {
        throw new BadRequestException(
          'Đã quá thời hạn 7 ngày kể từ khi kết thúc lớp, không thể mở lại lớp học',
        );
      }

      const sortedCompleted = await tx.enrollment.findMany({
        where: { classId, status: EnrollmentStatus.COMPLETED },
        orderBy: [{ studentId: 'asc' }, { enrolledDate: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }],
      });
      const studentIds = [...new Set(sortedCompleted.map(({ studentId }) => studentId))];
      const userIdsToLock = [...new Set([targetClass.teacherId, ...studentIds])];
      await tx.$queryRaw`SELECT id FROM "users" WHERE id IN (${Prisma.join(userIdsToLock)}) ORDER BY id ASC FOR UPDATE`;
      const users = await tx.user.findMany({
        where: { id: { in: userIdsToLock } },
        select: { id: true, roles: true, status: true },
      });
      const userMap = new Map(users.map((user) => [user.id, user]));
      const lockedTeacher = userMap.get(targetClass.teacherId);
      if (
        !lockedTeacher ||
        !lockedTeacher.roles.includes(Role.TEACHER) ||
        lockedTeacher.status !== UserStatus.ACTIVE
      ) {
        throw new BadRequestException(
          'Giáo viên phụ trách lớp hiện đã ngừng hoạt động, không thể mở lại lớp học',
        );
      }

      const relatedEnrollments = await tx.enrollment.findMany({
        where: {
          studentId: { in: studentIds },
          OR: [{ status: EnrollmentStatus.ACTIVE }, { classId: { not: classId } }],
        },
        select: { studentId: true, classId: true, status: true, enrolledDate: true, createdAt: true },
      });
      const blockedStudents = new Set<string>();
      const latestOtherEnrollment = new Map<string, Date>();
      for (const row of relatedEnrollments) {
        if (row.status === EnrollmentStatus.ACTIVE ||
          (row.classId !== classId && row.createdAt > targetClass.closedAt)) {
          blockedStudents.add(row.studentId);
        }
        const previous = latestOtherEnrollment.get(row.studentId);
        if (row.classId !== classId && (!previous || row.enrolledDate > previous)) {
          latestOtherEnrollment.set(row.studentId, row.enrolledDate);
        }
      }

      const restored = new Map<string, (typeof sortedCompleted)[number]>();
      for (const enrollment of sortedCompleted) {
        const user = userMap.get(enrollment.studentId);
        const latestElsewhere = latestOtherEnrollment.get(enrollment.studentId);
        const end = targetClass.actualEndDate;
        if (restored.has(enrollment.studentId) || blockedStudents.has(enrollment.studentId) ||
          (end && enrollment.leftDate?.getTime() !== end.getTime()) ||
          (latestElsewhere && latestElsewhere > (end ?? enrollment.enrolledDate)) ||
          !user?.roles.includes(Role.STUDENT) || user.status === UserStatus.INACTIVE) continue;
        restored.set(enrollment.studentId, enrollment);
      }

      const restoredStudentsCount = restored.size;
      if (restoredStudentsCount > 0) {
        await tx.enrollment.updateMany({
          where: { id: { in: [...restored.values()].map(({ id }) => id) } },
          data: { status: EnrollmentStatus.ACTIVE, leftDate: null },
        });
        await tx.user.updateMany({
          where: { id: { in: [...restored.keys()] } },
          data: { status: UserStatus.ACTIVE },
        });
        const byDate = new Map<number, string[]>();
        for (const enrollment of restored.values()) {
          const date = enrollment.enrolledDate.getTime();
          const ids = byDate.get(date) ?? [];
          ids.push(enrollment.studentId);
          byDate.set(date, ids);
        }
        for (const [date, ids] of byDate) {
          await tx.studentProfile.updateMany({
            where: { userId: { in: ids } },
            data: { currentClassId: classId, assignedClass: targetClass.code, enrolledAt: new Date(date) },
          });
        }
      }

      const latestAssignment = await tx.classTeacherAssignment.findFirst({
        where: { classId, teacherId: targetClass.teacherId },
        orderBy: [{ assignedFrom: 'desc' }, { createdAt: 'desc' }],
      });

      if (latestAssignment) {
        await tx.classTeacherAssignment.update({
          where: { id: latestAssignment.id },
          data: { assignedTo: null },
        });
      } else {
        await tx.classTeacherAssignment.create({
          data: {
            classId,
            teacherId: targetClass.teacherId,
            assignedFrom: targetClass.startDate,
            changedById: actor.id,
            reason: dto?.reason?.trim() || 'Mở lại lớp học trong thời hạn 7 ngày',
          },
        });
      }

      await tx.class.update({
        where: { id: classId },
        data: {
          status: resolveOpenClassStatus(targetClass.startDate, now),
          actualEndDate: null,
          closedReason: null,
          closedAt: null,
        },
      });

      await syncTeacherActiveClassesCount(tx, targetClass.teacherId);
      const renumberFn = this.sessionGenerator
        ? this.sessionGenerator.renumberActiveSessionsAndSyncExpectedEndDate.bind(
            this.sessionGenerator,
          )
        : undefined;
      const restoredSessionsCount = await restoreAutoCancelledSessionsOnReopenInTx(
        tx,
        classId,
        actor,
        renumberFn,
      );

      await writeAuditLog(tx, actor, {
        action: 'CLASS_REOPENED',
        targetType: 'Class',
        targetId: classId,
        metadata: {
          classCode: targetClass.code,
          reason: dto?.reason?.trim() ?? null,
          restoredStudentsCount,
          skippedStudentsCount: sortedCompleted.length - restoredStudentsCount,
          restoredSessionsCount,
        },
      });

      return {
        restoredStudentsCount,
        skippedStudentsCount: sortedCompleted.length - restoredStudentsCount,
      };
    }, { timeout: 15000, maxWait: 5000 });

    const detail = await this.queryService.getClassById(actor, classId, {
      includeInactiveEnrollments: true,
    });
    return { ...detail, reopenSummary };
  }
}
