import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { UserStatus } from '@prisma/client';
import type { AuthenticatedUser, JwtPayload } from '../auth/auth.types.js';
import { getHighestRole } from '../auth/role-hierarchy.util.js';
import { TokenService } from '../auth/token.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ActivityTrackerService } from './activity-tracker.service.js';

export const IDLE_TIMEOUT_MS = 60 * 60 * 1000; // 60 minutes

@Injectable()
export class SessionValidatorService {
  constructor(
    private readonly tokenService: TokenService,
    private readonly prisma: PrismaService,
    private readonly activityTracker: ActivityTrackerService,
  ) {}

  async validateSession(
    token: string,
    options?: { touchActivity?: boolean },
  ): Promise<AuthenticatedUser> {
    let payload: JwtPayload;
    try {
      payload = await this.tokenService.verifyAccessToken(token);
    } catch {
      throw new UnauthorizedException('Phiên đăng nhập không hợp lệ hoặc đã hết hạn');
    }

    const userRecord = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        fullName: true,
        phone: true,
        roles: true,
        status: true,
        tokenVersion: true,
        lastActivityAt: true,
      },
    });

    if (!userRecord) {
      throw new UnauthorizedException('Tài khoản không tồn tại');
    }

    if (userRecord.status === UserStatus.INACTIVE) {
      throw new ForbiddenException({
        message: 'Tài khoản đã bị khóa, vui lòng liên hệ trung tâm',
        code: 'ACCOUNT_INACTIVE',
      });
    }

    if (userRecord.tokenVersion !== payload.tokenVersion) {
      const recentRoleChange = await this.prisma.systemAuditLog?.findFirst({
        where: {
          targetType: 'User',
          targetId: userRecord.id,
          action: 'UPDATE_USER_ROLES_STATUS',
          ...(payload.iat ? { createdAt: { gte: new Date(payload.iat * 1000) } } : {}),
        },
        orderBy: { createdAt: 'desc' },
        select: { id: true, metadata: true },
      });
      const loggedNewVersion =
        recentRoleChange?.metadata &&
        typeof recentRoleChange.metadata === 'object' &&
        !Array.isArray(recentRoleChange.metadata) &&
        typeof (recentRoleChange.metadata as Record<string, unknown>).newRevision === 'number'
          ? ((recentRoleChange.metadata as Record<string, unknown>).newRevision as number)
          : undefined;
      if (
        recentRoleChange &&
        (loggedNewVersion === undefined || loggedNewVersion > payload.tokenVersion)
      ) {
        throw new UnauthorizedException({
          message:
            'Phiên đăng nhập đã hết hiệu lực do phân quyền hoặc trạng thái tài khoản vừa thay đổi, vui lòng đăng nhập lại',
          code: 'ROLE_OR_STATUS_CHANGED',
        });
      }
      throw new UnauthorizedException('Phiên đăng nhập đã hết hiệu lực, vui lòng đăng nhập lại');
    }

    const now = new Date();
    if (
      !payload.rememberMe &&
      userRecord.lastActivityAt &&
      now.getTime() - userRecord.lastActivityAt.getTime() > IDLE_TIMEOUT_MS
    ) {
      const revoked = await this.prisma.user.updateMany({
        where: {
          id: userRecord.id,
          tokenVersion: userRecord.tokenVersion,
          lastActivityAt: userRecord.lastActivityAt,
        },
        data: {
          tokenVersion: { increment: 1 },
        },
      });
      if (revoked.count === 0) return this.validateSession(token, options);
      throw new UnauthorizedException(
        'Phiên đăng nhập đã hết hạn do không hoạt động quá 60 phút',
      );
    }

    if (options?.touchActivity !== false) {
      await this.activityTracker.recordIfDue(
        userRecord.id,
        userRecord.lastActivityAt,
        now,
      );
    }

    return {
      id: userRecord.id,
      email: userRecord.email,
      fullName: userRecord.fullName,
      phone: userRecord.phone,
      roles: userRecord.roles,
      effectiveRole: getHighestRole(userRecord.roles),
      status: userRecord.status,
      tokenVersion: userRecord.tokenVersion,
      rememberMe: payload.rememberMe === true,
    };
  }
}
