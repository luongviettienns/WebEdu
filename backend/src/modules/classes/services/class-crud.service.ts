import { BadRequestException, ConflictException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { AcademicLevel, ClassStatus } from '@prisma/client';
import {
  DEFAULT_FINAL_WEIGHT,
  DEFAULT_MIDTERM_WEIGHT,
  DEFAULT_MINI_TEST_WEIGHT,
  DEFAULT_PASSING_SCORE,
  getAcademicLevelLabel,
  validateGradingConfig,
} from '../../../common/academic/academic-level.util.js';
import { PrismaService } from '../../../common/prisma/prisma.service.js';
import { writeAuditLog } from '../../../common/audit/audit-log.util.js';
import { NotificationAcademicTriggersService } from '../../notifications/services/notification-academic-triggers.service.js';
import { isPrismaUniqueConstraintError } from '../../../common/utils/prisma-error.util.js';
import { formatIsoDateUtc, resolveVnToday } from '../../../common/utils/timezone.util.js';
import { syncTeacherActiveClassesCount } from '../../../common/policies/teacher-invariants.policy.js';
import type { AuthenticatedUser } from '../../../common/auth/auth.types.js';
import type { CreateClassDto, UpdateClassDto } from '../dto/classes.dto.js';
import type { ClassItemDto } from '../classes.types.js';
import {
  assertClassIsEditable,
  assertValidTimeRange,
  calculateExpectedEndDate,
  normalizeScheduleDays,
  parseRequiredCalendarDate,
  resolveOpenClassStatus,
} from '../policies/class-schedule.util.js';
import {
  assertStartDateMutableInTx,
  assertValidActiveTeacherInDb,
  findNextScheduledSession,
  findTeacherScheduleConflictWarning,
  getClassMutabilityCountsInTx,
  resolveUpdateClassScheduleConflictInTx,
  resolveUpdatedClassSchedule,
  validateAndLockTeacherReassignment,
} from '../policies/class-session-lifecycle.util.js';
import {
  CLASS_ITEM_INCLUDE,
  normalizeAndValidateClassCode,
  toClassItemDto,
  validateClassTotalSessions,
  type ClassItemEntity,
} from '../mappers/class.mapper.js';
import { SessionGeneratorService } from '../../schedules/services/session-generator.service.js';

@Injectable()
export class ClassCrudService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessionGenerator: SessionGeneratorService,
    @Optional() private readonly academicNotifications?: NotificationAcademicTriggersService,
  ) {}

  async createClass(actor: AuthenticatedUser, dto: CreateClassDto): Promise<ClassItemDto> {
    const code = normalizeAndValidateClassCode(dto.code ?? '');
    if (!Object.values(AcademicLevel).includes(dto.level)) {
      throw new BadRequestException('Cấp độ lớp học không hợp lệ');
    }
    const gradingConfig = validateGradingConfig({
      miniTestWeight: dto.miniTestWeight ?? DEFAULT_MINI_TEST_WEIGHT,
      midtermWeight: dto.midtermWeight ?? DEFAULT_MIDTERM_WEIGHT,
      finalWeight: dto.finalWeight ?? DEFAULT_FINAL_WEIGHT,
      passingScore: dto.passingScore ?? DEFAULT_PASSING_SCORE,
    });
    const scheduleDays = normalizeScheduleDays(dto.scheduleDays ?? []);
    const { startTime: scheduleStartTime, endTime: scheduleEndTime } =
      assertValidTimeRange(dto.scheduleStartTime ?? '', dto.scheduleEndTime ?? '');
    const startDate = parseRequiredCalendarDate(dto.startDate, 'Ngày khai giảng không hợp lệ');
    const status = resolveOpenClassStatus(startDate);

    const notes = dto.notes?.trim() || null;

    try {
      const { created, scheduleConflictWarning, nextSession } = await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "users" WHERE id = ${dto.teacherId} FOR UPDATE`;
        await assertValidActiveTeacherInDb(tx, dto.teacherId);

        const duplicate = await tx.class.findUnique({ where: { code } });
        if (duplicate) throw new ConflictException('Mã lớp học đã tồn tại trong hệ thống');

        const totalSessions = validateClassTotalSessions(dto.totalSessions ?? 24);
        const expectedEndDate = calculateExpectedEndDate(startDate, scheduleDays, totalSessions);
        const warning = await findTeacherScheduleConflictWarning(tx, dto.teacherId, {
          scheduleDays,
          scheduleStartTime,
          scheduleEndTime,
          startDate,
          endDate: expectedEndDate,
        });

        const cls = (await tx.class.create({
          data: {
            code,
            level: dto.level,
            ...gradingConfig,
            teacherId: dto.teacherId,
            status,
            startDate,
            totalSessions,
            scheduleDays,
            scheduleStartTime,
            scheduleEndTime,
            expectedEndDate,
            notes,
          },
          include: CLASS_ITEM_INCLUDE,
        })) as unknown as ClassItemEntity;

        const creationDate = resolveVnToday(cls.createdAt);
        await tx.classTeacherAssignment.create({
          data: {
            classId: cls.id,
            teacherId: dto.teacherId,
            assignedFrom: startDate < creationDate ? startDate : creationDate,
            changedById: actor.id,
            reason: 'Phân công giáo viên khi khởi tạo lớp học',
          },
        });
        await this.sessionGenerator.generateInitialSessionsForClass(tx, actor, {
          id: cls.id,
          code: cls.code,
          startDate,
          scheduleDays,
          scheduleStartTime,
          scheduleEndTime,
          totalSessions,
        });
        await syncTeacherActiveClassesCount(tx, dto.teacherId);
        await writeAuditLog(tx, actor, {
          action: 'CLASS_CREATED',
          targetType: 'Class',
          targetId: cls.id,
          metadata: { code: cls.code, level: cls.level, ...gradingConfig, teacherId: dto.teacherId, status: cls.status, totalSessions, startDate: formatIsoDateUtc(startDate), expectedEndDate: formatIsoDateUtc(expectedEndDate) },
        });
        await this.academicNotifications?.onTeacherAssignedClassTx(tx, {
          teacherId: dto.teacherId, classId: cls.id, classCode: cls.code, levelLabel: getAcademicLevelLabel(cls.level), isReassignment: false, actorId: actor.id,
        });
        const nextSession = await findNextScheduledSession(tx, cls.id);
        return { created: cls, scheduleConflictWarning: warning, nextSession };
      });
      return toClassItemDto(created, scheduleConflictWarning, 0, false, nextSession);
    } catch (err: unknown) {
      if (isPrismaUniqueConstraintError(err)) {
        throw new ConflictException('Mã lớp học đã tồn tại trong hệ thống');
      }
      throw err;
    }
  }

  async updateClass(actor: AuthenticatedUser, classId: string, dto: UpdateClassDto): Promise<ClassItemDto> {
    try {
      const { updated, warning, completedSessionsCount, isStartDateLocked, nextSession } =
        await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "classes" WHERE id = ${classId} FOR UPDATE`;
        const existing = (await tx.class.findUnique({
          where: { id: classId },
          include: CLASS_ITEM_INCLUDE,
        })) as unknown as ClassItemEntity | null;
        if (!existing) throw new NotFoundException('Không tìm thấy lớp học');

        assertClassIsEditable(existing.status);

        const nextCode = dto.code !== undefined ? normalizeAndValidateClassCode(dto.code) : existing.code;
        if (nextCode !== existing.code) {
          const duplicate = await tx.class.findFirst({ where: { code: nextCode, id: { not: classId } } });
          if (duplicate) throw new ConflictException('Mã lớp học đã tồn tại trong hệ thống');
        }

        let nextLevel = existing.level;
        if (dto.level !== undefined && dto.level !== existing.level) {
          if (!Object.values(AcademicLevel).includes(dto.level)) {
            throw new BadRequestException('Cấp độ lớp học không hợp lệ');
          }
          const hasEnrollments =
            (existing.enrollments?.length ?? 0) > 0 || (existing._count?.enrollments ?? 0) > 0;
          const hasAssignments = (await tx.classAssignment.count({ where: { classId } })) > 0;
          const isStartedByDate =
            existing.status === ClassStatus.UPCOMING &&
            resolveOpenClassStatus(existing.startDate) === ClassStatus.ACTIVE;
          if (hasEnrollments || existing.status === ClassStatus.ACTIVE || isStartedByDate || hasAssignments) {
            throw new BadRequestException(
              'Không thể đổi cấp độ lớp học khi lớp đã có học viên, bài tập được giao hoặc đang diễn ra',
            );
          }
          nextLevel = dto.level;
        }
        const gradingConfig = validateGradingConfig({
          miniTestWeight: dto.miniTestWeight ?? existing.miniTestWeight,
          midtermWeight: dto.midtermWeight ?? existing.midtermWeight,
          finalWeight: dto.finalWeight ?? existing.finalWeight,
          passingScore: dto.passingScore ?? existing.passingScore,
        });

        const nextTeacherId = dto.teacherId ?? existing.teacherId;
        const teacherChanged = nextTeacherId !== existing.teacherId;
        const assignedFromDate = teacherChanged
          ? await validateAndLockTeacherReassignment(
              tx,
              classId,
              existing.teacherId,
              nextTeacherId,
              dto.teacherAssignedFrom,
            )
          : null;

        const {
          nextScheduleDays,
          nextStartTime,
          nextEndTime,
          nextStartDate,
          nextTotalSessions,
          nextExpectedEndDate,
          nextStatus,
          nextNotes,
        } = resolveUpdatedClassSchedule(existing, dto, validateClassTotalSessions);

        const startDateChanged =
          dto.startDate !== undefined &&
          nextStartDate.getTime() !== existing.startDate.getTime();
        if (startDateChanged) {
          await assertStartDateMutableInTx(tx, classId);
        }

        const reason = dto.teacherChangeReason?.trim() || 'Thay đổi giáo viên phụ trách lớp';
        if (teacherChanged && assignedFromDate) {
          await tx.classTeacherAssignment.updateMany({
            where: { classId, assignedTo: null },
            data: { assignedTo: assignedFromDate },
          });
          await tx.classTeacherAssignment.create({
            data: { classId, teacherId: nextTeacherId, assignedFrom: assignedFromDate, changedById: actor.id, reason },
          });
        }

        const cls = (await tx.class.update({
          where: { id: classId },
          data: {
            code: nextCode,
            level: nextLevel,
            ...gradingConfig,
            teacherId: nextTeacherId,
            status: nextStatus,
            startDate: nextStartDate,
            totalSessions: nextTotalSessions,
            scheduleDays: nextScheduleDays,
            scheduleStartTime: nextStartTime,
            scheduleEndTime: nextEndTime,
            expectedEndDate: existing.expectedEndDate ?? nextExpectedEndDate,
            notes: nextNotes,
          },
          include: CLASS_ITEM_INCLUDE,
        })) as unknown as ClassItemEntity;

        const reconciled = await this.sessionGenerator.reconcileRecurringSessionsAfterRuleUpdate(
          tx,
          actor,
          {
            classId: cls.id,
            classCode: cls.code,
            previousRule: {
              startDate: existing.startDate,
              scheduleDays: existing.scheduleDays,
              scheduleStartTime: existing.scheduleStartTime,
              scheduleEndTime: existing.scheduleEndTime,
              totalSessions: existing.totalSessions,
              expectedEndDate: existing.expectedEndDate,
            },
            nextRule: {
              startDate: nextStartDate,
              scheduleDays: nextScheduleDays,
              scheduleStartTime: nextStartTime,
              scheduleEndTime: nextEndTime,
              totalSessions: nextTotalSessions,
            },
          },
        );
        cls.expectedEndDate = reconciled.expectedEndDate;

        const scheduleWarning = await resolveUpdateClassScheduleConflictInTx(tx, {
          classId,
          nextTeacherId,
          teacherChanged,
          assignedFromDate,
          scheduleDays: nextScheduleDays,
          scheduleStartTime: nextStartTime,
          scheduleEndTime: nextEndTime,
          nextStartDate,
          effectiveEndDate: reconciled.expectedEndDate ?? nextExpectedEndDate,
        });

        if (nextCode !== existing.code) {
          await tx.studentProfile.updateMany({
            where: { currentClassId: classId },
            data: { assignedClass: nextCode },
          });
        }

        if (teacherChanged && assignedFromDate) {
          await syncTeacherActiveClassesCount(tx, existing.teacherId);
          await syncTeacherActiveClassesCount(tx, nextTeacherId);
          await writeAuditLog(tx, actor, {
            action: 'CLASS_TEACHER_CHANGED',
            targetType: 'Class',
            targetId: classId,
            metadata: {
              previousTeacherId: existing.teacherId,
              newTeacherId: nextTeacherId,
              assignedFrom: formatIsoDateUtc(assignedFromDate),
              reason,
            },
          });
          await this.academicNotifications?.onTeacherAssignedClassTx(tx, {
            teacherId: nextTeacherId, classId: cls.id, classCode: cls.code, levelLabel: getAcademicLevelLabel(cls.level), isReassignment: true, actorId: actor.id,
          });
        } else if (nextStatus !== existing.status) {
          await syncTeacherActiveClassesCount(tx, nextTeacherId);
        }

        await writeAuditLog(tx, actor, {
          action: 'CLASS_UPDATED',
          targetType: 'Class',
          targetId: classId,
          metadata: { code: cls.code, level: cls.level, ...gradingConfig, teacherId: cls.teacherId, status: cls.status, totalSessions: cls.totalSessions, expectedEndDate: formatIsoDateUtc(reconciled.expectedEndDate ?? nextExpectedEndDate) },
        });
        const mutability = startDateChanged ? { completedSessionsCount: 0, isStartDateLocked: false } : await getClassMutabilityCountsInTx(tx, classId);
        const nextSession = await findNextScheduledSession(tx, classId);
        return { updated: cls, warning: scheduleWarning, completedSessionsCount: mutability.completedSessionsCount, isStartDateLocked: mutability.isStartDateLocked, nextSession };
      });
      return toClassItemDto(updated, warning, completedSessionsCount, isStartDateLocked, nextSession);
    } catch (err: unknown) {
      if (isPrismaUniqueConstraintError(err)) {
        throw new ConflictException('Mã lớp học đã tồn tại trong hệ thống');
      }
      throw err;
    }
  }
}
