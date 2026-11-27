import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { NotificationType, Role, UserStatus } from '@prisma/client';
import { TokenService } from '../../common/auth/token.service.js';
import { NotificationDispatchService } from '../notifications/services/notification-dispatch.service.js';
import { SystemConfigService } from './services/system-config.service.js';
import { SystemUsersService } from './services/system-users.service.js';
import { UserRoleStatusService } from './services/user-role-status.service.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import type { AuthenticatedUser } from '../../common/auth/auth.types.js';

interface SystemSettingsTestFacade {
  listSystemUsers: SystemUsersService['listSystemUsers'];
  createSystemUser: SystemUsersService['createSystemUser'];
  updateUserRolesAndStatus: UserRoleStatusService['updateUserRolesAndStatus'];
  getSystemConfig: SystemConfigService['getSystemConfig'];
  getSystemConfigWithEtag: SystemConfigService['getSystemConfigWithEtag'];
  updateSystemConfig: SystemConfigService['updateSystemConfig'];
  listAuditLogs: SystemConfigService['listAuditLogs'];
}

describe('SystemSettings Services (Slice 2.4 - FUNC-013, SEC-07, SEC-09, SEC-10)', () => {
  let service: SystemSettingsTestFacade;

  interface MockSysUser {
    id: string;
    email: string;
    phone: string;
    fullName: string;
    roles: Role[];
    status: UserStatus;
    tokenVersion: number;
    createdAt: Date;
    updatedAt: Date;
    studentProfile?: { userId: string; currentClassId?: string | null } | null;
    enrollments?: Array<{ id: string }>;
  }

  let usersStore: Map<string, MockSysUser>;
  let settingsStore: Map<string, string>;
  let auditLogsStore: Array<Record<string, unknown>>;
  let mockPrisma: Record<string, unknown>;

  const superadminA: AuthenticatedUser = {
    id: 'sa-1',
    email: 'sa1@webedu.vn',
    fullName: 'Superadmin 1',
    phone: '0999000001',
    roles: [Role.SUPERADMIN],
    effectiveRole: Role.SUPERADMIN,
    status: UserStatus.ACTIVE,
    tokenVersion: 0,
  };

  const superadminB: AuthenticatedUser = {
    id: 'sa-2',
    email: 'sa2@webedu.vn',
    fullName: 'Superadmin 2',
    phone: '0999000002',
    roles: [Role.SUPERADMIN],
    effectiveRole: Role.SUPERADMIN,
    status: UserStatus.ACTIVE,
    tokenVersion: 0,
  };

  beforeEach(() => {
    usersStore = new Map();
    settingsStore = new Map();
    auditLogsStore = [];

    usersStore.set('sa-1', {
      id: 'sa-1',
      email: 'sa1@webedu.vn',
      phone: '0999000001',
      fullName: 'Superadmin 1',
      roles: [Role.SUPERADMIN],
      status: UserStatus.ACTIVE,
      tokenVersion: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    usersStore.set('sa-2', {
      id: 'sa-2',
      email: 'sa2@webedu.vn',
      phone: '0999000002',
      fullName: 'Superadmin 2',
      roles: [Role.SUPERADMIN],
      status: UserStatus.ACTIVE,
      tokenVersion: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const matchesUserWhere = (
      u: MockSysUser,
      w?: Record<string, unknown>,
    ): boolean => {
      if (!w) return true;
      if (Array.isArray(w.AND)) {
        return (w.AND as Array<Record<string, unknown>>).every((c) =>
          matchesUserWhere(u, c),
        );
      }
      if (Array.isArray(w.OR)) {
        return (w.OR as Array<Record<string, unknown>>).some((c) =>
          matchesUserWhere(u, c),
        );
      }
      if (
        w.id &&
        typeof w.id === 'object' &&
        'not' in w.id &&
        u.id === (w.id as { not: string }).not
      ) {
        return false;
      }
      if (
        w.id &&
        typeof w.id === 'object' &&
        'in' in w.id &&
        !(w.id.in as string[]).includes(u.id)
      ) return false;
      if (
        w.roles &&
        typeof w.roles === 'object' &&
        'has' in w.roles &&
        !u.roles.includes((w.roles as { has: Role }).has)
      ) {
        return false;
      }
      if (w.status && u.status !== w.status) return false;
      const matchText = (fieldVal: string, cond: unknown): boolean => {
        if (!cond || typeof cond !== 'object' || !('contains' in cond)) {
          return true;
        }
        const term = String((cond as { contains: string }).contains);
        return fieldVal.toLowerCase().includes(term.toLowerCase());
      };
      if (w.fullName && !matchText(u.fullName, w.fullName)) return false;
      if (w.email && !matchText(u.email, w.email)) return false;
      if (w.phone && !matchText(u.phone, w.phone)) return false;
      return true;
    };

    mockPrisma = {
      $queryRaw: vi.fn(
        async (strings: TemplateStringsArray, ...values: unknown[]) => {
          const sql = strings.join('?');
          const targetId = typeof values[0] === 'string' ? values[0] : '';
          if (sql.includes('FROM "users"')) {
            const locksSuperadmins = sql.includes('SUPERADMIN');
            return Array.from(usersStore.values())
              .filter(
                (u) =>
                  u.id === targetId ||
                  (locksSuperadmins &&
                    u.roles.includes(Role.SUPERADMIN) &&
                    u.status === UserStatus.ACTIVE),
              )
              .sort((a, b) => a.id.localeCompare(b.id))
              .map((u) => ({ id: u.id, roles: u.roles, status: u.status }));
          }
          return [];
        },
      ),
      user: {
        findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
          return usersStore.get(where.id) ?? null;
        }),
        findFirst: vi.fn(async () => null),
        findMany: vi.fn(
          async (args?: {
            where?: Record<string, unknown>;
            skip?: number;
            take?: number;
          }) => {
            const filtered = Array.from(usersStore.values()).filter((u) =>
              matchesUserWhere(u, args?.where),
            );
            const skip = args?.skip ?? 0;
            const take = args?.take ?? filtered.length;
            return filtered.slice(skip, skip + take);
          },
        ),
        count: vi.fn(async (args?: { where?: Record<string, unknown> }) => {
          let count = 0;
          for (const u of usersStore.values()) {
            if (matchesUserWhere(u, args?.where)) count += 1;
          }
          return count;
        }),
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const id = `sys-${usersStore.size + 1}`;
          const now = new Date();
          const record: MockSysUser = {
            id,
            email: data.email as string,
            phone: data.phone as string,
            fullName: data.fullName as string,
            roles: data.roles as Role[],
            status: (data.status as UserStatus) ?? UserStatus.ACTIVE,
            tokenVersion: 0,
            createdAt: now,
            updatedAt: now,
          };
          usersStore.set(id, record);
          return record;
        }),
        update: vi.fn(
          async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
            const u = usersStore.get(where.id)!;
            if (Array.isArray(data.roles)) u.roles = data.roles as Role[];
            if (typeof data.status === 'string') u.status = data.status as UserStatus;
            if (
              data.tokenVersion &&
              typeof data.tokenVersion === 'object' &&
              'increment' in data.tokenVersion
            ) {
              u.tokenVersion += Number(
                (data.tokenVersion as { increment: number }).increment,
              );
            }
            return u;
          },
        ),
      },
      teacherProfile: {
        upsert: vi.fn().mockResolvedValue({}),
      },
      studentProfile: {
        upsert: vi.fn().mockResolvedValue({}),
      },
      systemSetting: {
        findMany: vi.fn(async () => {
          return Array.from(settingsStore.entries()).map(([key, value]) => ({
            key,
            value,
          }));
        }),
        upsert: vi.fn(
          async ({
            where,
            update,
            create,
          }: {
            where: { key: string };
            update: { value: string };
            create: { key: string; value: string };
          }) => {
            const val = update?.value ?? create.value;
            settingsStore.set(where.key, val);
            return { key: where.key, value: val };
          },
        ),
      },
      systemAuditLog: {
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const entry = {
            id: `log-${auditLogsStore.length + 1}`,
            createdAt: new Date(),
            ...data,
          };
          auditLogsStore.unshift(entry);
          return entry;
        }),
        findMany: vi.fn(
          async (args?: {
            where?: { action?: string };
            skip?: number;
            take?: number;
          }) => {
            const actionFilter = args?.where?.action;
            const filtered = actionFilter
              ? auditLogsStore.filter((entry) => entry.action === actionFilter)
              : auditLogsStore;
            const skip = args?.skip ?? 0;
            const take = args?.take ?? filtered.length;
            return filtered.slice(skip, skip + take);
          },
        ),
        count: vi.fn(async (args?: { where?: { action?: string } }) => {
          const actionFilter = args?.where?.action;
          return actionFilter
            ? auditLogsStore.filter((entry) => entry.action === actionFilter).length
            : auditLogsStore.length;
        }),
      },
      class: {
        count: vi.fn(async () => 0),
      },
      $transaction: (() => {
        let txQueue = Promise.resolve();
        return vi.fn(async (cb: (tx: Record<string, unknown>) => Promise<unknown>) => {
          const prev = txQueue;
          let release!: () => void;
          const curr = new Promise<void>((r) => {
            release = r;
          });
          txQueue = prev.then(() => curr);
          await prev;
          try {
            return await cb(mockPrisma);
          } finally {
            release();
          }
        });
      })(),
    };

    const prisma = mockPrisma as unknown as PrismaService;
    const usersService = new SystemUsersService(prisma);
    const roleStatusService = new UserRoleStatusService(prisma);
    const configService = new SystemConfigService(prisma);

    service = {
      listSystemUsers: usersService.listSystemUsers.bind(usersService),
      createSystemUser: usersService.createSystemUser.bind(usersService),
      updateUserRolesAndStatus:
        roleStatusService.updateUserRolesAndStatus.bind(roleStatusService),
      getSystemConfig: configService.getSystemConfig.bind(configService),
      getSystemConfigWithEtag: configService.getSystemConfigWithEtag.bind(configService),
      updateSystemConfig: configService.updateSystemConfig.bind(configService),
      listAuditLogs: configService.listAuditLogs.bind(configService),
    };
  });

  it('prevents Superadmin from self-deactivating or self-removing SUPERADMIN role (FUNC-013)', async () => {
    await expect(
      service.updateUserRolesAndStatus(superadminA, 'sa-1', {
        status: UserStatus.INACTIVE,
      }),
    ).rejects.toThrowError(
      new BadRequestException(
        'Không thể tự vô hiệu hóa chính mình hoặc gỡ vai trò Superadmin cuối cùng',
      ),
    );

    await expect(
      service.updateUserRolesAndStatus(superadminA, 'sa-1', {
        roles: [Role.ADMIN],
      }),
    ).rejects.toThrowError(
      new BadRequestException(
        'Không thể tự vô hiệu hóa chính mình hoặc gỡ vai trò Superadmin cuối cùng',
      ),
    );
  });

  it('prevents Write-Skew race condition when two Superadmins concurrently demote/deactivate each other (SEC-07)', async () => {
    // SA-1 tries to deactivate SA-2 AND SA-2 tries to deactivate SA-1 simultaneously
    const results = await Promise.allSettled([
      service.updateUserRolesAndStatus(superadminA, 'sa-2', {
        status: UserStatus.INACTIVE,
      }),
      service.updateUserRolesAndStatus(superadminB, 'sa-1', {
        status: UserStatus.INACTIVE,
      }),
    ]);

    const fulfilledCount = results.filter((r) => r.status === 'fulfilled').length;
    const rejectedCount = results.filter((r) => r.status === 'rejected').length;

    // Strictly one succeeds and the second is blocked to preserve at least 1 active Superadmin!
    expect(fulfilledCount).toBe(1);
    expect(rejectedCount).toBe(1);

    const activeSuperadmins = Array.from(usersStore.values()).filter(
      (u) => u.roles.includes(Role.SUPERADMIN) && u.status === UserStatus.ACTIVE,
    );
    expect(activeSuperadmins).toHaveLength(1);
  });

  it('validates PNG/JPG magic bytes for center logo, rejects SVG XSS payload (SEC-09), and omits timezone field (Cleanup #15)', async () => {
    // Reject SVG disguised as data URI
    const svgBase64 = Buffer.from('<svg onload="alert(1)"></svg>').toString('base64');
    await expect(
      service.updateSystemConfig(superadminA, {
        centerName: 'Trung Tâm TD Hán Ngữ',
        centerLogoUrl: `data:image/svg+xml;base64,${svgBase64}`,
      }),
    ).rejects.toThrowError(BadRequestException);

    // Reject external https://*.png URL bypass (P1-2 / SEC-09)
    await expect(
      service.updateSystemConfig(superadminA, {
        centerName: 'Trung Tâm TD Hán Ngữ',
        centerLogoUrl: 'https://evil.example.com/fake-logo.png',
      }),
    ).rejects.toThrowError(BadRequestException);

    // Valid PNG magic bytes: 89 50 4E 47 0D 0A 1A 0A
    const validPngBuffer = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);
    const validPngDataUri = `data:image/png;base64,${validPngBuffer.toString('base64')}`;

    const config = await service.updateSystemConfig(superadminA, {
      centerName: 'Trung Tâm TD Hán Ngữ Mới',
      centerLogoUrl: validPngDataUri,
    });

    expect(config.centerName).toBe('Trung Tâm TD Hán Ngữ Mới');
    expect(config.centerLogoUrl).toBe(validPngDataUri);
    // Cleanup #15: Strictly no timezone property in system config response
    expect('timezone' in config).toBe(false);
  });

  it('lists and creates system users while blocking empty roles, pure STUDENT creation, and duplicate contacts (FUNC-013)', async () => {
    const allInitial = await service.listSystemUsers({ page: 1, limit: 10 });
    expect(allInitial.total).toBe(2);
    const initialList = await service.listSystemUsers({ search: 'sa1', page: 1, limit: 10 });
    expect(initialList.total).toBe(1);

    await expect(
      service.createSystemUser(superadminA, {
        fullName: 'Nhân Sự Rỗng Vai Trò',
        phone: '0988111222',
        email: 'empty.roles@webedu.vn',
        initialPassword: 'Password@123',
        roles: [],
      }),
    ).rejects.toThrowError(
      new BadRequestException('Phải chọn ít nhất một vai trò'),
    );

    await expect(
      service.createSystemUser(superadminA, {
        fullName: 'Học Viên Trái Luồng',
        phone: '0988111223',
        email: 'pure.student@webedu.vn',
        initialPassword: 'Password@123',
        roles: [Role.STUDENT],
      }),
    ).rejects.toThrowError(
      new BadRequestException(
        'Tài khoản Học viên phải được tạo qua luồng Đăng ký học viên để kiểm tra độ tuổi và đồng ý phụ huynh',
      ),
    );

    const createdDual = await service.createSystemUser(superadminA, {
      fullName: 'Admin Kiêm Giáo Viên',
      phone: '0988111224',
      email: 'dual.admin.teacher@webedu.vn',
      initialPassword: 'Password@123',
      roles: [Role.ADMIN, Role.TEACHER],
    });
    expect(createdDual.effectiveRole).toBe(Role.ADMIN);
    expect(createdDual.roles).toEqual([Role.ADMIN, Role.TEACHER]);
  });

  it('enforces role/status invariants for non-student PENDING_CLASS, pure student activation bypass, and active teacher demotion', async () => {
    const createdTeacher = await service.createSystemUser(superadminA, {
      fullName: 'Giáo Viên Đang Dạy',
      phone: '0988111225',
      email: 'active.teacher@webedu.vn',
      initialPassword: 'Password@123',
      roles: [Role.TEACHER],
    });

    await expect(
      service.updateUserRolesAndStatus(superadminA, createdTeacher.id, {
        status: UserStatus.PENDING_CLASS,
      }),
    ).rejects.toThrowError(
      new BadRequestException(
        'Trạng thái Chờ xếp lớp chỉ áp dụng cho tài khoản Học viên',
      ),
    );

    (mockPrisma.class as { count: ReturnType<typeof vi.fn> }).count.mockResolvedValueOnce(2);
    await expect(
      service.updateUserRolesAndStatus(superadminA, createdTeacher.id, {
        roles: [Role.ADMIN],
      }),
    ).rejects.toThrowError(/Giáo viên đang phụ trách 2 lớp/);

    usersStore.set('pending-student-1', {
      id: 'pending-student-1',
      email: 'pending1@webedu.vn',
      phone: '0988111226',
      fullName: 'Học Viên Chờ Lớp',
      roles: [Role.STUDENT],
      status: UserStatus.PENDING_CLASS,
      tokenVersion: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await expect(
      service.updateUserRolesAndStatus(superadminA, 'pending-student-1', {
        status: UserStatus.ACTIVE,
      }),
    ).rejects.toThrowError(
      new BadRequestException(
        'Tài khoản chờ xếp lớp chỉ được kích hoạt thông qua nghiệp vụ Xếp lớp ban đầu',
      ),
    );
  });

  it('rejects timezone and empty centerName on updateSystemConfig and paginates audit logs', async () => {
    await expect(
      service.updateSystemConfig(superadminA, {
        centerName: 'Trung Tâm TD Hán Ngữ',
        timezone: 'Asia/Bangkok',
      }),
    ).rejects.toThrowError(
      new BadRequestException(
        'Trường múi giờ đã bị loại bỏ khỏi cấu hình hệ thống',
      ),
    );

    await expect(
      service.updateSystemConfig(superadminA, {
        centerName: '   ',
      }),
    ).rejects.toThrowError(
      new BadRequestException('Tên trung tâm không được để trống'),
    );

    await service.updateSystemConfig(superadminA, {
      centerName: 'Trung Tâm TD Hán Ngữ',
      centerLogoUrl: null,
    });
    const logs = await service.listAuditLogs({ page: 1, limit: 10 });
    expect(logs.total).toBeGreaterThanOrEqual(1);
  });

  it('filters listSystemUsers by role, status, and search (FUNC-013)', async () => {
    usersStore.set('teacher-active', {
      id: 'teacher-active',
      email: 'teacher.active@webedu.vn',
      phone: '0911000001',
      fullName: 'Giáo Viên Hoạt Động',
      roles: [Role.TEACHER],
      status: UserStatus.ACTIVE,
      tokenVersion: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    usersStore.set('teacher-inactive', {
      id: 'teacher-inactive',
      email: 'teacher.inactive@webedu.vn',
      phone: '0911000002',
      fullName: 'Giáo Viên Bị Khóa',
      roles: [Role.ADMIN, Role.TEACHER],
      status: UserStatus.INACTIVE,
      tokenVersion: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    usersStore.set('student-pending', {
      id: 'student-pending',
      email: 'student.pending@webedu.vn',
      phone: '0911000003',
      fullName: 'Học Viên Chờ Lớp',
      roles: [Role.STUDENT],
      status: UserStatus.PENDING_CLASS,
      tokenVersion: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const teachersOnly = await service.listSystemUsers({ role: Role.TEACHER });
    expect(teachersOnly.total).toBe(2);
    expect(teachersOnly.items.map((u) => u.id).sort()).toEqual([
      'teacher-active',
      'teacher-inactive',
    ]);

    const inactiveOnly = await service.listSystemUsers({ status: UserStatus.INACTIVE });
    expect(inactiveOnly.total).toBe(1);
    expect(inactiveOnly.items[0]?.id).toBe('teacher-inactive');

    const combined = await service.listSystemUsers({
      role: Role.TEACHER,
      status: UserStatus.ACTIVE,
      search: 'hoạt động',
    });
    expect(combined.total).toBe(1);
    expect(combined.items[0]?.id).toBe('teacher-active');

    const emptyCombined = await service.listSystemUsers({
      role: Role.STUDENT,
      status: UserStatus.INACTIVE,
    });
    expect(emptyCombined.total).toBe(0);
    expect(emptyCombined.items).toEqual([]);
  });

  it('filters listAuditLogs by exact trimmed action (FUNC-007)', async () => {
    await service.updateSystemConfig(superadminA, {
      centerName: 'Trung Tâm TD Hán Ngữ',
    });
    await service.createSystemUser(superadminA, {
      fullName: 'Nhân Viên Mới',
      phone: '0988555444',
      email: 'staff.audit@webedu.vn',
      initialPassword: 'Password@123',
      roles: [Role.ADMIN],
    });

    const configOnly = await service.listAuditLogs({
      action: '  UPDATE_SYSTEM_CONFIG  ',
      page: 1,
      limit: 10,
    });
    expect(configOnly.total).toBe(1);
    expect(configOnly.items).toHaveLength(1);
    expect((configOnly.items[0] as { action: string }).action).toBe(
      'UPDATE_SYSTEM_CONFIG',
    );

    const allWithBlankAction = await service.listAuditLogs({
      action: '   ',
      page: 1,
      limit: 10,
    });
    expect(allWithBlankAction.total).toBe(2);
  });

  it('shows the recorded class and course names and resolves the affected user on old logs', async () => {
    auditLogsStore.push(
      { targetType: 'User', targetId: 'sa-2' },
      { targetType: 'User', targetId: 'removed-user' },
      { targetType: 'Class', targetId: 'removed-class', metadata: { classCode: 'HSK1-A' } },
      { targetType: 'Course', targetId: 'removed-course', metadata: { code: 'HSK1', name: 'Tiếng Trung sơ cấp' } },
      { targetType: 'SystemSetting', targetId: 'CENTER_NAME' },
    );
    const logs = await service.listAuditLogs({ page: 1, limit: 10 });
    expect(logs.items.map(({ targetLabel }) => targetLabel)).toEqual([
      'Superadmin 2',
      null,
      'HSK1-A',
      'Tiếng Trung sơ cấp (HSK1)',
      'Thông tin trung tâm',
    ]);
  });

  it('enforces shared superadmin-protection policy across system-users & user-role-status', async () => {
    const nonSuperadminActor: AuthenticatedUser = {
      id: 'admin-actor',
      email: 'admin.actor@webedu.vn',
      fullName: 'Regular Admin',
      phone: '0999000099',
      roles: [Role.ADMIN],
      effectiveRole: Role.ADMIN,
      status: UserStatus.ACTIVE,
      tokenVersion: 0,
    };

    await expect(
      service.createSystemUser(nonSuperadminActor, {
        fullName: 'Unauthorized Create',
        phone: '0988777666',
        email: 'unauth.create@webedu.vn',
        initialPassword: 'Password@123',
        roles: [Role.ADMIN],
      }),
    ).rejects.toThrowError(ForbiddenException);

    // createSystemUser locks only the acting superadmin row (FOR SHARE), not all superadmins
    const queryRawMock = mockPrisma.$queryRaw as ReturnType<typeof vi.fn>;
    queryRawMock.mockClear();
    await service.createSystemUser(superadminA, {
      fullName: 'Scoped Actor Lock Admin',
      phone: '0988777665',
      email: 'scoped.lock@webedu.vn',
      initialPassword: 'Password@123',
      roles: [Role.ADMIN],
    });
    expect(queryRawMock).toHaveBeenCalledTimes(1);

    // Demoting the last OTHER active Superadmin uses canonical message from assertAnotherActiveSuperadminRemains
    queryRawMock.mockResolvedValueOnce([
      { id: 'sa-2', roles: [Role.SUPERADMIN], status: UserStatus.ACTIVE },
    ]);
    await expect(
      service.updateUserRolesAndStatus(superadminA, 'sa-2', {
        status: UserStatus.INACTIVE,
      }),
    ).rejects.toThrowError(
      new BadRequestException(
        'Hệ thống bắt buộc duy trì tối thiểu 1 Superadmin đang hoạt động',
      ),
    );
  });

  it('rejects role changes from a stale account revision before writing', async () => {
    usersStore.get('sa-2')!.tokenVersion = 1;
    await expect(service.updateUserRolesAndStatus(superadminA, 'sa-2', {
      expectedRevision: 0, roles: [Role.ADMIN],
    })).rejects.toBeInstanceOf(ConflictException);
    expect(usersStore.get('sa-2')?.roles).toContain(Role.SUPERADMIN);
  });

  it('re-verifies freshActor inside createSystemUser transaction after acquiring locks', async () => {
    usersStore.get('sa-1')!.tokenVersion = 1;
    await expect(
      service.createSystemUser(superadminA, {
        fullName: 'Stale Token Create',
        phone: '0988777664',
        email: 'stale.actor@webedu.vn',
        initialPassword: 'Password@123',
        roles: [Role.ADMIN],
      }),
    ).rejects.toThrowError(UnauthorizedException);
  });

  it('BUG-QA-15: caches getSystemConfig within TTL and invalidates immediately on updateSystemConfig', async () => {
    const systemSettingMock = mockPrisma.systemSetting as { findMany: ReturnType<typeof vi.fn> };
    systemSettingMock.findMany.mockClear();

    const first = await service.getSystemConfig(60_000);
    const second = await service.getSystemConfig(60_000);
    expect(second).toEqual(first);
    expect(systemSettingMock.findMany).toHaveBeenCalledTimes(1);

    await service.updateSystemConfig(superadminA, {
      centerName: 'TD Hán Ngữ Cache Test',
    });
    const refreshed = await service.getSystemConfig(60_000);
    expect(refreshed.centerName).toBe('TD Hán Ngữ Cache Test');
    expect(systemSettingMock.findMany.mock.calls.length).toBeGreaterThanOrEqual(2);

    const withEtag = await service.getSystemConfigWithEtag(60_000);
    expect(withEtag.etag).toMatch(/^"[A-Za-z0-9_-]+"$/);
    expect(withEtag.config.centerName).toBe('TD Hán Ngữ Cache Test');
  });

  it('rotates session cookie payload on self secondary-role update, logs newTokenVersion, exposes hasEnrollmentHistory, and dispatches USER_ROLES_UPDATED notification only for non-self non-pure-superadmin active role changes', async () => {
    const notificationsCreated: Array<Record<string, unknown>> = [];
    const enrichedPrisma: Record<string, unknown> = {
      ...mockPrisma,
      notification: {
        createMany: vi.fn(async ({ data }: { data: Array<Record<string, unknown>> }) => {
          notificationsCreated.push(...data);
          return { count: data.length };
        }),
      },
      enrollment: {
        count: vi.fn(async ({ where }: { where: { studentId: string } }) =>
          where.studentId === 'enrolled-user' ? 1 : 0,
        ),
      },
    };
    enrichedPrisma.$transaction = vi.fn(
      async (cb: (tx: Record<string, unknown>) => Promise<unknown>) => cb(enrichedPrisma),
    );
    const jwtService = new JwtService({ secret: 'test-jwt-secret' });
    const configService = {
      get: vi.fn((key: string) => (key === 'JWT_SECRET' ? 'test-jwt-secret' : undefined)),
    } as unknown as ConfigService;
    const tokenService = new TokenService(jwtService, configService);
    const notificationDispatch = new NotificationDispatchService();
    const roleStatusWithDeps = new UserRoleStatusService(
      enrichedPrisma as unknown as PrismaService,
      tokenService,
      notificationDispatch,
    );

    usersStore.set('enrolled-user', {
      id: 'enrolled-user',
      email: 'enrolled@webedu.vn',
      phone: '0911222333',
      fullName: 'Học Viên Đã Xếp Lớp',
      roles: [Role.STUDENT],
      status: UserStatus.ACTIVE,
      tokenVersion: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
      studentProfile: { userId: 'enrolled-user', currentClassId: 'cls-1' },
      enrollments: [{ id: 'enr-1' }],
    });
    usersStore.set('staff-user', {
      id: 'staff-user',
      email: 'staff@webedu.vn',
      phone: '0911222444',
      fullName: 'Nhân Sự Đa Vai Trò',
      roles: [Role.ADMIN],
      status: UserStatus.ACTIVE,
      tokenVersion: 2,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const listed = await service.listSystemUsers({ page: 1, limit: 20 });
    const enrolledDto = listed.items.find((u) => u.id === 'enrolled-user');
    const staffDto = listed.items.find((u) => u.id === 'staff-user');
    expect(enrolledDto?.hasEnrollmentHistory).toBe(true);
    expect(staffDto?.hasEnrollmentHistory).toBe(false);

    // 1. Self secondary-role update rotates JWT with rememberMe and skips self notification
    const selfResult = await roleStatusWithDeps.updateUserRolesAndStatusWithSession(
      { ...superadminA, rememberMe: true },
      'sa-1',
      { roles: [Role.SUPERADMIN, Role.ADMIN] },
    );
    expect(selfResult.rotatedSession).toBeDefined();
    expect(selfResult.rotatedSession?.expiresIn).toBe(7 * 24 * 60 * 60);
    const decodedSelf = await jwtService.verifyAsync<{ tokenVersion: number; rememberMe?: boolean }>(
      selfResult.rotatedSession!.accessToken,
      { secret: 'test-jwt-secret' },
    );
    expect(decodedSelf.tokenVersion).toBe(1);
    expect(decodedSelf.rememberMe).toBe(true);
    expect(notificationsCreated).toHaveLength(0);

    // 2. Updating another user's roles dispatches USER_ROLES_UPDATED and records newTokenVersion in audit metadata
    const staffResult = await roleStatusWithDeps.updateUserRolesAndStatusWithSession(
      { ...superadminA, tokenVersion: 1 },
      'staff-user',
      { roles: [Role.ADMIN, Role.TEACHER] },
    );
    expect(staffResult.rotatedSession).toBeUndefined();
    expect(staffResult.user.revision).toBe(3);
    expect(notificationsCreated).toHaveLength(1);
    expect(notificationsCreated[0]).toMatchObject({
      recipientId: 'staff-user',
      type: NotificationType.USER_ROLES_UPDATED,
      linkPath: '/profile',
    });
    expect(String(notificationsCreated[0]?.body)).toContain('Admin, Giáo viên');
    const latestAudit = auditLogsStore[0] as { action: string; metadata?: Record<string, unknown> };
    expect(latestAudit.action).toBe('UPDATE_USER_ROLES_STATUS');
    expect(latestAudit.metadata?.newRevision).toBe(3);

    // 3. Status-only change or pure SUPERADMIN role change does NOT dispatch notification
    await roleStatusWithDeps.updateUserRolesAndStatusWithSession(
      { ...superadminA, tokenVersion: 1 },
      'staff-user',
      { status: UserStatus.INACTIVE },
    );
    await roleStatusWithDeps.updateUserRolesAndStatusWithSession(
      { ...superadminA, tokenVersion: 1 },
      'sa-2',
      { roles: [Role.SUPERADMIN] },
    );
    expect(notificationsCreated).toHaveLength(1);
  });
});
