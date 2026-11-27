import crypto from 'node:crypto';
import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { AuthenticatedUser } from '../../../common/auth/auth.types.js';
import { writeAuditLog } from '../../../common/audit/audit-log.util.js';
import { PrismaService } from '../../../common/prisma/prisma.service.js';
import { RedisService } from '../../../common/redis/redis.service.js';
import { validateLogoImageDataUri } from '../../../common/utils/audit-sanitize.util.js';
import { resolvePagination } from '../../../common/utils/pagination.util.js';
import type {
  ListAuditLogsQueryDto,
  UpdateSystemConfigDto,
} from '../dto/system-settings.dto.js';
import {
  DEFAULT_CENTER_NAME,
  SETTING_KEY_AI_GRADING_CONFIG,
  SETTING_KEY_CENTER_LOGO_URL,
  SETTING_KEY_CENTER_NAME,
} from '../system-settings.constants.js';

export interface SystemConfigResponseDto {
  centerName: string;
  centerLogoUrl: string | null;
}

const SYSTEM_CONFIG_CACHE_TTL_MS = 60_000;
const SYSTEM_CONFIG_REDIS_KEY = 'webedu:system-config:v1';
const SYSTEM_CONFIG_REDIS_TTL_SECONDS = 300;

export interface SystemConfigWithEtag {
  config: SystemConfigResponseDto;
  etag: string;
}

export function computeSystemConfigEtag(config: SystemConfigResponseDto): string {
  const hash = crypto.createHash('sha1').update(JSON.stringify(config)).digest('base64url');
  return `"${hash}"`;
}

@Injectable()
export class SystemConfigService {
  private cachedConfig: { value: SystemConfigResponseDto; etag: string; expiresAt: number } | null = null;

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly redis?: RedisService,
  ) {}

  invalidateCache(): void {
    this.cachedConfig = null;
    void this.redis?.del(SYSTEM_CONFIG_REDIS_KEY);
  }

  async getSystemConfig(
    cacheTtlMs = process.env.NODE_ENV === 'test' ? 0 : SYSTEM_CONFIG_CACHE_TTL_MS,
  ): Promise<SystemConfigResponseDto> {
    const { config } = await this.getSystemConfigWithEtag(cacheTtlMs);
    return config;
  }

  async getSystemConfigWithEtag(
    cacheTtlMs = process.env.NODE_ENV === 'test' ? 0 : SYSTEM_CONFIG_CACHE_TTL_MS,
  ): Promise<SystemConfigWithEtag> {
    const now = Date.now();
    if (cacheTtlMs > 0 && this.cachedConfig && this.cachedConfig.expiresAt > now) {
      return { config: this.cachedConfig.value, etag: this.cachedConfig.etag };
    }

    if (cacheTtlMs > 0) {
      const fromRedis = await this.redis?.getJson<{ value: SystemConfigResponseDto; etag: string }>(
        SYSTEM_CONFIG_REDIS_KEY,
      );
      if (fromRedis?.value && fromRedis.etag) {
        this.cachedConfig = {
          value: fromRedis.value,
          etag: fromRedis.etag,
          expiresAt: now + cacheTtlMs,
        };
        return { config: fromRedis.value, etag: fromRedis.etag };
      }
    }

    const rows = await this.prisma.systemSetting.findMany({
      where: {
        key: {
          in: [SETTING_KEY_CENTER_NAME, SETTING_KEY_CENTER_LOGO_URL],
        },
      },
    });

    const map = new Map<string, string>();
    for (const row of rows) {
      map.set(row.key, row.value);
    }

    const centerName = map.get(SETTING_KEY_CENTER_NAME) || DEFAULT_CENTER_NAME;
    const logoValue = map.get(SETTING_KEY_CENTER_LOGO_URL) || null;

    const result: SystemConfigResponseDto = {
      centerName,
      centerLogoUrl: logoValue,
    };
    const etag = computeSystemConfigEtag(result);
    if (cacheTtlMs > 0) {
      this.cachedConfig = { value: result, etag, expiresAt: now + cacheTtlMs };
      await this.redis?.setJson(
        SYSTEM_CONFIG_REDIS_KEY,
        { value: result, etag },
        SYSTEM_CONFIG_REDIS_TTL_SECONDS,
      );
    }
    return { config: result, etag };
  }

  async updateSystemConfig(
    actor: AuthenticatedUser,
    dto: UpdateSystemConfigDto,
  ): Promise<SystemConfigResponseDto> {
    if ('timezone' in dto && dto.timezone !== undefined) {
      throw new BadRequestException(
        'Trường múi giờ đã bị loại bỏ khỏi cấu hình hệ thống',
      );
    }

    const centerName = (dto.centerName ?? '').trim();
    if (!centerName) {
      throw new BadRequestException('Tên trung tâm không được để trống');
    }

    const rawLogo =
      dto.centerLogoUrl !== undefined
        ? dto.centerLogoUrl
        : dto.centerLogoBase64;
    const trimmedLogo = rawLogo ? rawLogo.trim() : '';

    // Only allow empty/null (clear logo) or valid PNG/JPEG base64 data URI verified by Magic Bytes
    if (trimmedLogo) {
      const validation = validateLogoImageDataUri(trimmedLogo);
      if (!validation.valid) {
        throw new BadRequestException(
          validation.reason ??
            'Logo chỉ chấp nhận định dạng ảnh .png hoặc .jpg hợp lệ',
        );
      }
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.systemSetting.upsert({
        where: { key: SETTING_KEY_CENTER_NAME },
        update: { value: centerName },
        create: {
          key: SETTING_KEY_CENTER_NAME,
          value: centerName,
          description: 'Tên hiển thị trung tâm trên toàn hệ thống',
        },
      });

      if (rawLogo !== undefined) {
        await tx.systemSetting.upsert({
          where: { key: SETTING_KEY_CENTER_LOGO_URL },
          update: { value: trimmedLogo },
          create: {
            key: SETTING_KEY_CENTER_LOGO_URL,
            value: trimmedLogo,
            description: 'Logo trung tâm (PNG/JPG Data URI hoặc URL)',
          },
        });
      }

      await writeAuditLog(tx, actor, {
        action: 'UPDATE_SYSTEM_CONFIG',
        targetType: 'SystemSetting',
        targetId: SETTING_KEY_CENTER_NAME,
        metadata: {
          centerName,
          hasLogo: Boolean(trimmedLogo),
        },
      });
    });

    this.cachedConfig = null;
    await this.redis?.del(SYSTEM_CONFIG_REDIS_KEY);
    return this.getSystemConfig();
  }

  async listAuditLogs(query: ListAuditLogsQueryDto) {
    const { page, limit, skip } = resolvePagination(query, 20);
    const trimmedAction = query?.action?.trim();
    const where: Prisma.SystemAuditLogWhereInput = trimmedAction
      ? { action: trimmedAction }
      : {};

    const [items, total] = await Promise.all([
      this.prisma.systemAuditLog.findMany({
        where,
        include: {
          actor: {
            select: {
              id: true,
              fullName: true,
              email: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.systemAuditLog.count({ where }),
    ]);

    const unresolved = items.map((item) => {
      const { targetType, targetId, metadata } = item;
      const details =
        metadata && typeof metadata === 'object' && !Array.isArray(metadata)
          ? metadata
          : {};
      const code = targetType === 'Class' ? details.classCode ?? details.code : details.code;
      let label: string | null = null;
      if (targetType === 'Class' && typeof code === 'string') label = code;
      if (targetType === 'Course' && typeof details.name === 'string') {
        label = typeof code === 'string' ? `${details.name} (${code})` : details.name;
      }
      if (targetType === 'SystemSetting') {
        if (targetId === SETTING_KEY_CENTER_NAME) label = 'Thông tin trung tâm';
        if (targetId === SETTING_KEY_AI_GRADING_CONFIG) label = 'Cấu hình chấm điểm bằng AI';
      }
      return { ...item, targetLabel: label };
    });

    const resolve = async (
      type: string,
      find: (ids: string[]) => PromiseLike<Array<{ id: string; label: string }>>,
    ) => {
      const ids = new Set<string>();
      for (const item of unresolved) {
        if (item.targetType === type && item.targetId && !item.targetLabel) ids.add(item.targetId);
      }
      const rows = ids.size ? await find([...ids]) : [];
      return rows.map(({ id, label }) => [`${type}:${id}`, label] as const);
    };
    const labels = new Map((await Promise.all([
      resolve('User', async (ids) => (await this.prisma.user.findMany({
        where: { id: { in: ids } },
        select: { id: true, fullName: true },
      })).map(({ id, fullName }) => ({ id, label: fullName }))),
      resolve('Class', async (ids) => (await this.prisma.class.findMany({
        where: { id: { in: ids } },
        select: { id: true, code: true },
      })).map(({ id, code }) => ({ id, label: code }))),
      resolve('Course', async (ids) => (await this.prisma.course.findMany({
        where: { id: { in: ids } },
        select: { id: true, name: true, code: true },
      })).map(({ id, name, code }) => ({ id, label: `${name} (${code})` }))),
      resolve('Assessment', async (ids) => (await this.prisma.assessment.findMany({
        where: { id: { in: ids } },
        select: { id: true, title: true },
      })).map(({ id, title }) => ({ id, label: title }))),
      resolve('ClassAssignment', async (ids) => (await this.prisma.classAssignment.findMany({
        where: { id: { in: ids } },
        select: { id: true, assessment: { select: { title: true } }, class: { select: { code: true } } },
      })).map((row) => ({ id: row.id, label: `${row.assessment.title} · ${row.class.code}` }))),
      resolve('Submission', async (ids) => (await this.prisma.submission.findMany({
        where: { id: { in: ids } },
        select: {
          id: true,
          attemptNumber: true,
          student: { select: { fullName: true } },
          classAssignment: { select: { assessment: { select: { title: true } } } },
        },
      })).map((row) => ({
        id: row.id,
        label: `${row.student.fullName} · ${row.classAssignment.assessment.title} (lần ${row.attemptNumber})`,
      }))),
    ])).flat());

    return {
      items: unresolved.map((item) => ({
        ...item,
        targetLabel: item.targetLabel || labels.get(`${item.targetType}:${item.targetId}`) || null,
      })),
      total,
      page,
      limit,
    };
  }
}
