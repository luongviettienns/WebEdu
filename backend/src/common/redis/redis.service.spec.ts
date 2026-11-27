import { describe, expect, it, vi } from 'vitest';
import type { ConfigService } from '@nestjs/config';
import { RedisService, type RedisLike } from './redis.service.js';
import { parseRedisConnection } from './redis-scripts.util.js';

function createConfig(values: Record<string, string | undefined>): ConfigService {
  return {
    get: (key: string) => values[key],
  } as unknown as ConfigService;
}

describe('RedisService & connection parser', () => {
  it('parses redis:// and rediss:// URLs and rejects non-redis protocols', () => {
    expect(parseRedisConnection('redis://user:pass%401@cache.internal:6380/2')).toEqual({
      host: 'cache.internal',
      port: 6380,
      username: 'user',
      password: 'pass@1',
      db: 2,
      tls: undefined,
    });
    expect(parseRedisConnection('rediss://redis.cloud:6381')).toMatchObject({
      host: 'redis.cloud',
      port: 6381,
      tls: {},
    });
    expect(parseRedisConnection('http://localhost:6379')).toBeNull();
    expect(parseRedisConnection('  ')).toBeNull();
  });

  it('fails open cleanly when REDIS_URL is absent', async () => {
    const prevUrl = process.env.REDIS_URL;
    delete process.env.REDIS_URL;
    try {
      const service = new RedisService(createConfig({ REDIS_URL: '' }));
      expect(service.isAvailable()).toBe(false);
      await expect(service.getJson('k')).resolves.toBeNull();
      await expect(service.setJson('k', { a: 1 }, 60)).resolves.toBe(false);
      await expect(service.incrWithExpiry('rl', 1000)).resolves.toBeNull();
      await expect(service.acquireCooldown('cd', 1000)).resolves.toBeNull();
      await expect(service.acquireLock('lk', 't1', 1000)).resolves.toBeNull();
      await service.del('k');
      await service.releaseLock('lk', 't1');
    } finally {
      if (prevUrl !== undefined) process.env.REDIS_URL = prevUrl;
    }
  });

  it('reads/writes JSON, rate-limit counters, cooldowns, and locks when Redis is ready', async () => {
    const setSpy = vi.fn().mockResolvedValue('OK');
    const delSpy = vi.fn().mockResolvedValue(1);
    const client: RedisLike = {
      status: 'ready',
      get: vi.fn().mockResolvedValue('{"count":3}'),
      set: setSpy,
      del: delSpy,
      eval: vi
        .fn()
        .mockResolvedValueOnce([4, 59_000])
        .mockResolvedValueOnce(0)
        .mockResolvedValueOnce(42_000)
        .mockResolvedValueOnce(1),
    };
    const service = new RedisService(createConfig({ REDIS_URL: 'redis://localhost:6379' }), client);

    expect(service.isAvailable()).toBe(true);
    await expect(service.getJson<{ count: number }>('notif:1')).resolves.toEqual({ count: 3 });
    await expect(service.setJson('notif:1', { count: 4 }, 10)).resolves.toBe(true);
    expect(setSpy).toHaveBeenCalledWith('notif:1', '{"count":4}', 'EX', 10);

    await expect(service.incrWithExpiry('rl:login', 60_000)).resolves.toEqual({
      count: 4,
      ttlMs: 59_000,
    });
    await expect(service.acquireCooldown('cd:otp', 60_000)).resolves.toEqual({
      acquired: true,
      remainingMs: 0,
    });
    await expect(service.acquireCooldown('cd:otp', 60_000)).resolves.toEqual({
      acquired: false,
      remainingMs: 42_000,
    });
    await expect(service.acquireLock('lock:due', 'tok', 5000)).resolves.toBe(true);
    await service.releaseLock('lock:due', 'tok');
    await service.del('notif:1');
    expect(delSpy).toHaveBeenCalledWith('notif:1');
  });

  it('fails open when a ready client throws on command', async () => {
    const client: RedisLike = {
      status: 'ready',
      get: vi.fn().mockRejectedValue(new Error('ETIMEDOUT')),
      set: vi.fn().mockRejectedValue(new Error('ETIMEDOUT')),
      del: vi.fn().mockRejectedValue(new Error('ETIMEDOUT')),
      eval: vi.fn().mockRejectedValue(new Error('ETIMEDOUT')),
    };
    const service = new RedisService(createConfig({ REDIS_URL: 'redis://localhost:6379' }), client);

    await expect(service.getJson('k')).resolves.toBeNull();
    await expect(service.setJson('k', 1, 5)).resolves.toBe(false);
    await expect(service.incrWithExpiry('k', 5000)).resolves.toBeNull();
    await expect(service.acquireCooldown('k', 5000)).resolves.toBeNull();
    await expect(service.acquireLock('k', 'tok', 5000)).resolves.toBeNull();
  });
});
