import { describe, it, expect, vi, afterEach } from 'vitest';
import { HttpException, HttpStatus } from '@nestjs/common';
import type { Request } from 'express';
import type { PrismaService } from '../prisma/prisma.service.js';
import {
  acquireEmailCooldownOrThrow,
  assertRateLimitNotBlocked,
  assertRateLimitNotExceeded,
  releaseEmailCooldown,
  resolveClientIp,
} from './auth-rate-limit.util.js';
import type { RedisService } from '../redis/redis.service.js';

describe('auth-rate-limit.util', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('resolves client IP, strips IPv4-mapped IPv6 prefix ::ffff:, and truncates at 64 chars', () => {
    expect(
      resolveClientIp({ ip: '::ffff:192.168.1.25' } as unknown as Request),
    ).toBe('192.168.1.25');

    expect(
      resolveClientIp({
        ip: '',
        socket: { remoteAddress: '10.0.0.9' },
      } as unknown as Request),
    ).toBe('10.0.0.9');

    expect(resolveClientIp({} as unknown as Request)).toBe('unknown');

    const longIp = 'a'.repeat(80);
    expect(resolveClientIp({ ip: longIp } as unknown as Request)).toHaveLength(64);
  });

  it('allows requests under rate limit, handles boundary timestamps, and throws 429 when blocked_until > now', async () => {
    vi.useFakeTimers();
    const fixedNow = new Date('2026-04-06T12:00:00.000Z');
    vi.setSystemTime(fixedNow);

    const queryRawMock = vi
      .fn()
      // 1. Empty rows
      .mockResolvedValueOnce([])
      // 2. Null blocked_until
      .mockResolvedValueOnce([
        {
          key: 'login:ip:127.0.0.1',
          points: 1,
          last_attempt_at: fixedNow,
          blocked_until: null,
        },
      ])
      // 3. Exact boundary blocked_until === now (must NOT throw)
      .mockResolvedValueOnce([
        {
          key: 'login:ip:127.0.0.1',
          points: 10,
          last_attempt_at: fixedNow,
          blocked_until: new Date(fixedNow.getTime()),
        },
      ])
      // 4. Blocked in future with default error message
      .mockResolvedValueOnce([
        {
          key: 'login:ip:127.0.0.1',
          points: 11,
          last_attempt_at: fixedNow,
          blocked_until: new Date(fixedNow.getTime() + 1),
        },
      ])
      // 5. Blocked in future with custom error message
      .mockResolvedValueOnce([
        {
          key: 'login:ip:127.0.0.1',
          points: 12,
          last_attempt_at: fixedNow,
          blocked_until: new Date(fixedNow.getTime() + 60_000),
        },
      ]);

    const prismaMock = {
      $queryRaw: queryRawMock,
    } as unknown as PrismaService;

    await expect(
      assertRateLimitNotExceeded(prismaMock, {
        key: 'login:ip:127.0.0.1',
        maxPoints: 10,
        windowMs: 15_000,
        blockDurationMs: 90_000,
      }),
    ).resolves.toBeUndefined();

    // Verify windowStart (now - windowMs) and blockUntil (now + blockDurationMs) passed to SQL
    const firstCallArgs = queryRawMock.mock.calls[0] ?? [];
    expect(firstCallArgs).toContainEqual(new Date(fixedNow.getTime() - 15_000));
    expect(firstCallArgs).toContainEqual(new Date(fixedNow.getTime() + 90_000));

    await expect(
      assertRateLimitNotExceeded(prismaMock, {
        key: 'login:ip:127.0.0.1',
        maxPoints: 10,
        windowMs: 60_000,
        blockDurationMs: 60_000,
      }),
    ).resolves.toBeUndefined();

    await expect(
      assertRateLimitNotExceeded(prismaMock, {
        key: 'login:ip:127.0.0.1',
        maxPoints: 10,
        windowMs: 60_000,
        blockDurationMs: 60_000,
      }),
    ).resolves.toBeUndefined();

    await expect(
      assertRateLimitNotExceeded(prismaMock, {
        key: 'login:ip:127.0.0.1',
        maxPoints: 10,
        windowMs: 60_000,
        blockDurationMs: 60_000,
      }),
    ).rejects.toThrow(
      new HttpException(
        'Quá nhiều yêu cầu từ địa chỉ IP này. Vui lòng thử lại sau',
        HttpStatus.TOO_MANY_REQUESTS,
      ),
    );

    await expect(
      assertRateLimitNotExceeded(prismaMock, {
        key: 'login:ip:127.0.0.1',
        maxPoints: 10,
        windowMs: 60_000,
        blockDurationMs: 60_000,
        errorMessage: 'IP bị chặn tạm thời',
      }),
    ).rejects.toThrow(
      new HttpException('IP bị chặn tạm thời', HttpStatus.TOO_MANY_REQUESTS),
    );
  });

  it('uses Redis rate limit, cooldown, and release when RedisService is ready', async () => {
    const queryRawMock = vi.fn();
    const deleteManyMock = vi.fn().mockResolvedValue({ count: 1 });
    const prismaMock = {
      $queryRaw: queryRawMock,
      emailRateLimit: { deleteMany: deleteManyMock },
    } as unknown as PrismaService;

    const delSpy = vi.fn().mockResolvedValue(undefined);
    const redisMock = {
      isAvailable: vi.fn().mockReturnValue(true),
      getJson: vi.fn().mockResolvedValueOnce({ until: Date.now() + 60_000 }).mockResolvedValueOnce(null),
      incrWithExpiry: vi.fn().mockResolvedValueOnce({ count: 1, ttlMs: 60_000 }).mockResolvedValueOnce({ count: 6, ttlMs: 60_000 }),
      setJson: vi.fn().mockResolvedValue(true),
      acquireCooldown: vi.fn().mockResolvedValueOnce({ acquired: true, remainingMs: 0 }).mockResolvedValueOnce({ acquired: false, remainingMs: 30_000 }),
      del: delSpy,
    } as unknown as RedisService;

    await expect(
      assertRateLimitNotBlocked(prismaMock, 'login:ip:1.2.3.4', 'Blocked', redisMock),
    ).rejects.toThrow('Blocked');

    await expect(
      assertRateLimitNotExceeded(
        prismaMock,
        { key: 'rl:1', maxPoints: 5, windowMs: 60_000, blockDurationMs: 60_000, errorMessage: 'Too fast' },
        redisMock,
      ),
    ).resolves.toBeUndefined();

    await expect(
      assertRateLimitNotExceeded(
        prismaMock,
        { key: 'rl:2', maxPoints: 5, windowMs: 60_000, blockDurationMs: 60_000, errorMessage: 'Too fast' },
        redisMock,
      ),
    ).rejects.toThrow('Too fast');

    await expect(
      acquireEmailCooldownOrThrow(prismaMock, 'hash1', 60_000, 'Cooldown', new Date(), redisMock),
    ).resolves.toBeUndefined();
    await expect(
      acquireEmailCooldownOrThrow(prismaMock, 'hash1', 60_000, 'Cooldown', new Date(), redisMock),
    ).rejects.toThrow('Cooldown');

    await releaseEmailCooldown(prismaMock, 'hash1', redisMock);
    expect(delSpy).toHaveBeenCalledWith('rl:cooldown:hash1');
    expect(deleteManyMock).toHaveBeenCalledTimes(1);
    expect(queryRawMock).not.toHaveBeenCalled();
  });
});
