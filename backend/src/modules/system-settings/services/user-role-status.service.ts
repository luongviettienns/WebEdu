import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { EnrollmentStatus, NotificationType, Prisma, Role, UserStatus } from '@prisma/client';
import { PrismaService } from '../../../common/prisma/prisma.service.js';
import { writeAuditLog } from '../../../common/audit/audit-log.util.js';
import {
  assertAnotherActiveSuperadminRemains,
  assertFreshActiveSuperadminActorInTx,
  assertSuperadminNotSelfDeactivating,
  lockUserAndActiveSuperadmins,
} from '../../../common/auth/superadmin-protection.policy.js';
import { TokenService } from '../../../common/auth/token.service.js';
import type { AuthenticatedUser } from '../../../common/auth/auth.types.js';
import { loadEnrollmentFacts } from '../../../common/policies/enrollment-invariants.policy.js';
import {
  assertNoActiveClassesLed,
  countEffectiveActiveClasses,
} from '../../../common/policies/teacher-invariants.policy.js';
import { NotificationDispatchService } from '../../notifications/services/notification-dispatch.service.js';
import { buildNotificationContent } from '../../notifications/utils/notification-message.util.js';
import { requireStudentRoleDate } from './student-role-date.util.js';
import type { UpdateUserRolesStatusDto } from '../dto/system-settings.dto.js';
import {
  toSystemUserDto,
  type SystemUserItemDto,
} from '../mappers/system-user.mapper.js';

const LAST_SUPERADMIN_MESSAGE =
  'Không thể tự vô hiệu hóa chính mình hoặc gỡ vai trò Superadmin cuối cùng';
const ROLE_ORDER: readonly Role[] = [Role.SUPERADMIN, Role.ADMIN, Role.TEACHER, Role.STUDENT];
const ROLE_LABELS_VI: Record<Role, string> = {
  [Role.SUPERADMIN]: 'Superadmin',
  [Role.ADMIN]: 'Admin',
  [Role.TEACHER]: 'Giáo viên',
  [Role.STUDENT]: 'Học viên',
};

export interface UpdateUserRolesSessionResult {
  user: SystemUserItemDto;
  rotatedSession?: { accessToken: string; expiresIn: number };
}

/**
 * Role/status mutation for any account. Enforces maintaining at least one
 * ACTIVE Superadmin, preventing activation bypass of class placement, and
 * preventing stripping a teacher who still leads classes. Every change
 * revokes sessions via a tokenVersion bump (rotating cookie on self-update).
 */
@Injectable()
export class UserRoleStatusService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly tokenService?: TokenService,
    @Optional() private readonly notificationDispatch?: NotificationDispatchService,
  ) {}

  async updateUserRolesAndStatus(
    actor: AuthenticatedUser,
    targetUserId: string,
    dto: UpdateUserRolesStatusDto,
  ): Promise<SystemUserItemDto> {
    const result = await this.updateUserRolesAndStatusWithSession(
      actor,
      targetUserId,
      dto,
    );
    return result.user;
  }

  async updateUserRolesAndStatusWithSession(
    actor: AuthenticatedUser,
    targetUserId: string,
    dto: UpdateUserRolesStatusDto,
  ): Promise<UpdateUserRolesSessionResult> {
    if (
      targetUserId === actor.id &&
      ((dto.status !== undefined && dto.status !== UserStatus.ACTIVE) ||
        (dto.roles !== undefined && !dto.roles.includes(Role.SUPERADMIN)))
    ) {
      throw new BadRequestException(LAST_SUPERADMIN_MESSAGE);
    }

    if (dto.roles !== undefined && dto.roles.length === 0) {
      throw new BadRequestException('Tài khoản phải có ít nhất một vai trò');
    }

    const { userDto, updatedTokenAccount } = await this.prisma.$transaction((tx) =>
      this.executeRoleStatusUpdateTx(tx, actor, targetUserId, dto),
    );

    const rotatedSession =
      targetUserId === actor.id && this.tokenService
        ? await this.tokenService.signAccessToken(
            updatedTokenAccount,
            actor.rememberMe === true,
          )
        : undefined;

    return {
      user: userDto,
      ...(rotatedSession ? { rotatedSession } : {}),
    };
  }

  private async executeRoleStatusUpdateTx(
    tx: Prisma.TransactionClient,
    actor: AuthenticatedUser,
    targetUserId: string,
    dto: UpdateUserRolesStatusDto,
  ): Promise<{
    userDto: SystemUserItemDto;
    updatedTokenAccount: { id: string; email: string; tokenVersion: number };
  }> {
    const lockedSuperadmins = await lockUserAndActiveSuperadmins(tx, targetUserId);
    await assertFreshActiveSuperadminActorInTx(
      tx,
      actor,
      'Chỉ Quản trị tối cao (Superadmin) mới có quyền phân quyền hoặc đổi trạng thái người dùng',
    );

    const targetUser = await tx.user.findUnique({
      where: { id: targetUserId },
      include: { studentProfile: true, teacherProfile: true },
    });
    if (!targetUser) {
      throw new NotFoundException('Không tìm thấy tài khoản');
    }

    if (dto.expectedRevision !== undefined && dto.expectedRevision !== targetUser.tokenVersion) {
      throw new ConflictException('Tài khoản đã thay đổi. Vui lòng mở lại biểu mẫu');
    }

    const nextRoles =
      dto.roles !== undefined
        ? Array.from(new Set(dto.roles))
        : targetUser.roles;
    const nextStatus = dto.status ?? targetUser.status;
    assertSuperadminNotSelfDeactivating(
      actor,
      { id: targetUserId, roles: targetUser.roles },
      nextStatus,
    );

    // F3: Prevent stale form from granting ADMIN/SUPERADMIN while deactivating or to inactive user
    const isGrantingAdminPrivilege =
      dto.roles !== undefined &&
      ((dto.roles.includes(Role.ADMIN) &&
        !targetUser.roles.includes(Role.ADMIN)) ||
        (dto.roles.includes(Role.SUPERADMIN) &&
          !targetUser.roles.includes(Role.SUPERADMIN)));

    if (nextStatus === UserStatus.INACTIVE && isGrantingAdminPrivilege) {
      throw new BadRequestException(
        'Không thể cấp quyền quản trị (ADMIN/SUPERADMIN) cho tài khoản bị vô hiệu hóa',
      );
    }

    // F4: Prevent removing STUDENT role if user has an active class enrollment
    if (
      targetUser.roles.includes(Role.STUDENT) &&
      !nextRoles.includes(Role.STUDENT)
    ) {
      const activeEnrollmentCount = await tx.enrollment.count({
        where: {
          studentId: targetUserId,
          status: EnrollmentStatus.ACTIVE,
        },
      });
      if (activeEnrollmentCount > 0) {
        throw new BadRequestException(
          'Không thể gỡ vai trò Học viên khi học viên đang có lớp học đang hoạt động',
        );
      }
    }

    if (
      !nextRoles.includes(Role.STUDENT) &&
      nextStatus === UserStatus.PENDING_CLASS
    ) {
      throw new BadRequestException(
        'Trạng thái Chờ xếp lớp chỉ áp dụng cho tài khoản Học viên',
      );
    }

    const enrollmentFacts =
      nextRoles.includes(Role.STUDENT) || Boolean(targetUser.studentProfile)
        ? await loadEnrollmentFacts(tx, targetUserId, targetUser.studentProfile)
        : { hasActiveEnrollment: false, hasActiveOrCompletedEnrollment: false, hasEverBeenEnrolled: false };

    // Forbid bypassing initial enrollment or reactivating a dropped
    // pure student without an active/completed enrollment
    const willBePureStudent =
      nextRoles.length === 1 && nextRoles[0] === Role.STUDENT;
    if (willBePureStudent) {
      const { hasActiveOrCompletedEnrollment } = enrollmentFacts;

      if (!hasActiveOrCompletedEnrollment && nextStatus === UserStatus.ACTIVE) {
        throw new BadRequestException(
          'Tài khoản chờ xếp lớp chỉ được kích hoạt thông qua nghiệp vụ Xếp lớp ban đầu',
        );
      }
      if (hasActiveOrCompletedEnrollment && nextStatus === UserStatus.PENDING_CLASS) {
        throw new BadRequestException(
          'Không thể chuyển học viên đã xếp lớp về lại trạng thái Chờ xếp lớp',
        );
      }
    }

    // Cannot deactivate or strip TEACHER while still leading active/upcoming classes
    const isDroppingActiveTeacher =
      targetUser.roles.includes(Role.TEACHER) &&
      (nextStatus === UserStatus.INACTIVE ||
        !nextRoles.includes(Role.TEACHER));
    if (isDroppingActiveTeacher) {
      const { effective } = await countEffectiveActiveClasses(
        tx,
        targetUserId,
        targetUser.teacherProfile?.activeClassesCount ?? 0,
      );
      assertNoActiveClassesLed(effective);
    }

    const wasActiveSuperadmin =
      targetUser.roles.includes(Role.SUPERADMIN) &&
      targetUser.status === UserStatus.ACTIVE;
    const willBeActiveSuperadmin =
      nextRoles.includes(Role.SUPERADMIN) && nextStatus === UserStatus.ACTIVE;
    if (wasActiveSuperadmin && !willBeActiveSuperadmin) {
      assertAnotherActiveSuperadminRemains(targetUserId, lockedSuperadmins);
    }

    const previousRoles = [...targetUser.roles];
    const previousStatus = targetUser.status;
    const rolesChanged =
      previousRoles.length !== nextRoles.length ||
      previousRoles.some((r) => !nextRoles.includes(r));

    const dateOfBirth = nextRoles.includes(Role.STUDENT) && !targetUser.studentProfile
      ? requireStudentRoleDate(dto.dateOfBirth)
      : null;
    const updated = await tx.user.update({
      where: { id: targetUserId },
      data: {
        roles: nextRoles,
        status: nextStatus,
        tokenVersion: { increment: 1 },
      },
    });

    if (nextRoles.includes(Role.TEACHER)) {
      await tx.teacherProfile.upsert({
        where: { userId: targetUserId },
        update: {},
        create: { userId: targetUserId, activeClassesCount: 0 },
      });
    }

    if (dateOfBirth) {
      await tx.studentProfile.create({ data: { userId: targetUserId, dateOfBirth } });
    }

    await writeAuditLog(tx, actor, {
      action: 'UPDATE_USER_ROLES_STATUS',
      targetType: 'User',
      targetId: targetUserId,
      metadata: {
        previousRoles,
        newRoles: nextRoles,
        previousStatus,
        newStatus: nextStatus,
        newRevision: updated.tokenVersion,
      },
    });

    if (
      rolesChanged &&
      targetUserId !== actor.id &&
      nextStatus !== UserStatus.INACTIVE &&
      nextRoles.some((r) => r !== Role.SUPERADMIN) &&
      this.notificationDispatch
    ) {
      const roleLabels = ROLE_ORDER.filter((r) => nextRoles.includes(r)).map(
        (r) => ROLE_LABELS_VI[r],
      );
      const copy = buildNotificationContent({
        type: NotificationType.USER_ROLES_UPDATED,
        roleLabels,
      });
      await this.notificationDispatch.dispatchManyTx(tx, [
        {
          recipientId: targetUserId,
          type: NotificationType.USER_ROLES_UPDATED,
          ...copy,
          linkPath: '/profile',
          dedupKey: `role_update:${targetUserId}:${updated.tokenVersion}`,
        },
      ]);
    }

    return {
      userDto: toSystemUserDto(
        updated,
        Boolean(targetUser.studentProfile || dateOfBirth),
        enrollmentFacts.hasActiveOrCompletedEnrollment,
      ),
      updatedTokenAccount: {
        id: updated.id,
        email: updated.email,
        tokenVersion: updated.tokenVersion,
      },
    };
  }
}
