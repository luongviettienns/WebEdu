import { HttpException, HttpStatus } from '@nestjs/common';
import type { Request } from 'express';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { RedisService } from '../redis/redis.service.js';

export interface RateLimitOptions {
  key: string;
  maxPoints: number;
  windowMs: number;
  blockDurationMs: number;
  errorMessage?: string;
  fixedWindow?: boolean;
}

export interface RateLimitRecord {
  key: string;
  points: number;
  last_attempt_at: Date;
  blocked_until: Date | null;
}

export function resolveClientIp(req: Request): string {
  let ip = req.ip || req.socket?.remoteAddress || 'unknown';
  if (ip.startsWith('::ffff:')) {
    ip = ip.substring(7);
  }
  return ip.slice(0, 64);
}

export async function assertRateLimitNotBlocked(
  prisma: PrismaService,
  key: string,
  errorMessage: string,
  redis?: RedisService,
): Promise<void> {
  if (redis?.isAvailable()) {
    const blocked = await redis.getJson<{ until: number }>(`rl:block:${key}`);
    if (blocked && blocked.until > Date.now()) {
      throw new HttpException(errorMessage, HttpStatus.TOO_MANY_REQUESTS);
    }
    return;
  }

  const rows = await prisma.$queryRaw<Array<{ blocked_until: Date }>>`
    SELECT "blocked_until" FROM "auth_rate_limits"
    WHERE "key" = ${key} AND "blocked_until" > ${new Date()}
  `;
  if (rows.length > 0) throw new HttpException(errorMessage, HttpStatus.TOO_MANY_REQUESTS);
}

/**
 * Multi-instance safe rate limiter powered by Redis atomic Lua scripts with PostgreSQL fallback.
 * Enforces window counts and block duration across any number of app instances.
 */
export async function assertRateLimitNotExceeded(
  prisma: PrismaService,
  options: RateLimitOptions,
  redis?: RedisService,
): Promise<void> {
  const {
    key,
    maxPoints,
    windowMs,
    blockDurationMs,
    errorMessage = 'Quá nhiều yêu cầu từ địa chỉ IP này. Vui lòng thử lại sau',
    fixedWindow = false,
  } = options;

  const nowMs = Date.now();
  if (redis?.isAvailable()) {
    const blockKey = `rl:block:${key}`;
    const blocked = await redis.getJson<{ until: number }>(blockKey);
    if (blocked && blocked.until > nowMs) {
      throw new HttpException(errorMessage, HttpStatus.TOO_MANY_REQUESTS);
    }

    const res = await redis.incrWithExpiry(`rl:${key}`, windowMs);
    if (res !== null) {
      if (res.count > maxPoints) {
        await redis.setJson(
          blockKey,
          { until: nowMs + blockDurationMs },
          Math.max(1, Math.ceil(blockDurationMs / 1000)),
        );
        await redis.del(`rl:${key}`);
        throw new HttpException(errorMessage, HttpStatus.TOO_MANY_REQUESTS);
      }
      return;
    }
  }

  const now = new Date(nowMs);
  const windowStart = new Date(now.getTime() - windowMs);
  const blockUntil = new Date(now.getTime() + blockDurationMs);

  const rows = await prisma.$queryRaw<RateLimitRecord[]>`
    INSERT INTO "auth_rate_limits" ("key", "points", "last_attempt_at", "blocked_until")
    VALUES (${key}, 1, ${now}, NULL)
    ON CONFLICT ("key") DO UPDATE
      SET
        "points" = CASE
          WHEN "auth_rate_limits"."blocked_until" IS NOT NULL AND "auth_rate_limits"."blocked_until" > ${now}
            THEN "auth_rate_limits"."points"
          WHEN "auth_rate_limits"."blocked_until" IS NOT NULL AND "auth_rate_limits"."blocked_until" <= ${now}
            THEN 1
          WHEN "auth_rate_limits"."last_attempt_at" < ${windowStart}
            THEN 1
          ELSE "auth_rate_limits"."points" + 1
        END,
        "blocked_until" = CASE
          WHEN "auth_rate_limits"."blocked_until" IS NOT NULL AND "auth_rate_limits"."blocked_until" > ${now}
            THEN "auth_rate_limits"."blocked_until"
          WHEN "auth_rate_limits"."blocked_until" IS NOT NULL AND "auth_rate_limits"."blocked_until" <= ${now}
            THEN NULL
          WHEN "auth_rate_limits"."last_attempt_at" >= ${windowStart} AND ("auth_rate_limits"."points" + 1) > ${maxPoints}
            THEN ${blockUntil}
          ELSE NULL
        END,
        "last_attempt_at" = CASE
          WHEN ${fixedWindow} AND "auth_rate_limits"."blocked_until" IS NULL
            AND "auth_rate_limits"."last_attempt_at" >= ${windowStart}
            THEN "auth_rate_limits"."last_attempt_at"
          ELSE ${now}
        END
    RETURNING "key", "points", "last_attempt_at", "blocked_until"
  `;

  const record = rows[0];
  if (
    record &&
    record.blocked_until &&
    new Date(record.blocked_until).getTime() > now.getTime()
  ) {
    throw new HttpException(errorMessage, HttpStatus.TOO_MANY_REQUESTS);
  }
}

/**
 * Atomically enforces a per-email cooldown using `email_rate_limits` conditional upsert.
 */
export async function acquireEmailCooldownOrThrow(
  prisma: PrismaService,
  emailHash: string,
  cooldownMs: number,
  errorMessage: string,
  now = new Date(),
  redis?: RedisService,
): Promise<void> {
  if (redis?.isAvailable()) {
    const cd = await redis.acquireCooldown(`rl:cooldown:${emailHash}`, cooldownMs);
    if (cd !== null) {
      if (!cd.acquired) {
        throw new HttpException(errorMessage, HttpStatus.TOO_MANY_REQUESTS);
      }
      return;
    }
  }

  const cutoff = new Date(now.getTime() - cooldownMs);
  const allowedRows = await prisma.$queryRaw<Array<{ email_hash: string }>>`
    INSERT INTO "email_rate_limits" ("email_hash", "last_requested_at")
    VALUES (${emailHash}, ${now})
    ON CONFLICT ("email_hash") DO UPDATE
      SET "last_requested_at" = EXCLUDED."last_requested_at"
      WHERE "email_rate_limits"."last_requested_at" <= ${cutoff}
    RETURNING "email_hash"
  `;

  if (allowedRows.length === 0) {
    throw new HttpException(errorMessage, HttpStatus.TOO_MANY_REQUESTS);
  }
}

/** Clears both Redis and PostgreSQL email cooldown entries after an upstream mail failure rollback. */
export async function releaseEmailCooldown(
  prisma: PrismaService,
  emailHash: string,
  redis?: RedisService,
): Promise<void> {
  await Promise.allSettled([
    prisma.emailRateLimit.deleteMany({ where: { emailHash } }),
    redis?.del(`rl:cooldown:${emailHash}`) ?? Promise.resolve(),
  ]);
}
