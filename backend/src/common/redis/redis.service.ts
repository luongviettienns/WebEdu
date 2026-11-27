import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import {
  ACQUIRE_COOLDOWN_SCRIPT,
  RATE_LIMIT_INCR_SCRIPT,
  RELEASE_LOCK_SCRIPT,
  parseRedisConnection,
} from './redis-scripts.util.js';

export const REDIS_TEST_CLIENT = 'REDIS_TEST_CLIENT';

export interface RedisLike {
  status: string;
  connect?: () => Promise<void>;
  quit?: () => Promise<unknown>;
  disconnect?: () => void;
  on?: (event: string, listener: (...args: unknown[]) => void) => unknown;
  get(key: string): Promise<string | null>;
  set(key: string, value: string, secondsToken: 'EX', seconds: number): Promise<unknown>;
  set(
    key: string,
    value: string,
    millisecondsToken: 'PX',
    milliseconds: number,
    nx: 'NX',
  ): Promise<unknown>;
  del(...keys: string[]): Promise<number>;
  eval(script: string, numkeys: number, ...args: (string | number)[]): Promise<unknown>;
}

/** Fail-open Redis client wrapper with atomic Lua primitives for caches, locks, and rate limits. */
@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private readonly client: RedisLike | null;
  private readonly redisUrl: string | null;

  constructor(
    @Optional() configService?: ConfigService,
    @Optional() @Inject(REDIS_TEST_CLIENT) testClient?: RedisLike,
  ) {
    const rawUrl = configService?.get<string>('REDIS_URL') ?? process.env.REDIS_URL ?? '';
    this.redisUrl = rawUrl.trim() || null;

    if (testClient) {
      this.client = testClient;
      return;
    }

    const parsed = this.redisUrl ? parseRedisConnection(this.redisUrl) : null;
    if (!parsed) {
      this.client = null;
      return;
    }

    const client = new Redis({
      ...parsed,
      lazyConnect: true,
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1,
      connectTimeout: 2000,
      retryStrategy: (times: number) => Math.min(times * 500, 10_000),
    });
    client.on('error', (err: Error) => {
      this.logger.warn(`Redis connection error (fail-open fallback active): ${err.message}`);
    });
    this.client = client;
  }

  async onModuleInit(): Promise<void> {
    if (!this.client?.connect) return;
    try {
      await this.client.connect();
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Redis unavailable at startup (falling back to DB/memory): ${msg}`);
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (!this.client) return;
    try {
      if (this.client.quit && this.client.status === 'ready') {
        await this.client.quit();
        return;
      }
      this.client.disconnect?.();
    } catch {
      this.client.disconnect?.();
    }
  }

  getRedisUrl(): string | null {
    return this.redisUrl;
  }

  getRawClient(): Redis | null {
    return this.client instanceof Redis ? this.client : null;
  }

  isAvailable(): boolean {
    return this.client !== null && this.client.status === 'ready';
  }

  async getJson<T>(key: string): Promise<T | null> {
    if (!this.isAvailable() || !this.client) return null;
    try {
      const raw = await this.client.get(key);
      if (!raw) return null;
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  async setJson<T>(key: string, value: T, ttlSeconds: number): Promise<boolean> {
    if (!this.isAvailable() || !this.client || ttlSeconds <= 0) return false;
    try {
      await this.client.set(key, JSON.stringify(value), 'EX', Math.ceil(ttlSeconds));
      return true;
    } catch {
      return false;
    }
  }

  async del(...keys: string[]): Promise<void> {
    if (!this.isAvailable() || !this.client || keys.length === 0) return;
    try {
      await this.client.del(...keys);
    } catch {
      // Fail open on cache invalidation errors; TTL bounds staleness.
    }
  }

  async incrWithExpiry(
    key: string,
    windowMs: number,
  ): Promise<{ count: number; ttlMs: number } | null> {
    if (!this.isAvailable() || !this.client) return null;
    try {
      const result = await this.client.eval(RATE_LIMIT_INCR_SCRIPT, 1, key, windowMs);
      if (!Array.isArray(result) || result.length < 2) return null;
      const count = Number(result[0]);
      const ttlMs = Math.max(0, Number(result[1]));
      return Number.isFinite(count) ? { count, ttlMs } : null;
    } catch {
      return null;
    }
  }

  async acquireCooldown(
    key: string,
    ttlMs: number,
  ): Promise<{ acquired: boolean; remainingMs: number } | null> {
    if (!this.isAvailable() || !this.client) return null;
    try {
      const result = Number(await this.client.eval(ACQUIRE_COOLDOWN_SCRIPT, 1, key, ttlMs));
      if (!Number.isFinite(result)) return null;
      return { acquired: result === 0, remainingMs: Math.max(0, result) };
    } catch {
      return null;
    }
  }

  async acquireLock(key: string, token: string, ttlMs: number): Promise<boolean | null> {
    if (!this.isAvailable() || !this.client) return null;
    try {
      const res = await this.client.set(key, token, 'PX', Math.max(100, ttlMs), 'NX');
      return res === 'OK';
    } catch {
      return null;
    }
  }

  async releaseLock(key: string, token: string): Promise<void> {
    if (!this.isAvailable() || !this.client) return;
    try {
      await this.client.eval(RELEASE_LOCK_SCRIPT, 1, key, token);
    } catch {
      // Lock expires via PX TTL if release fails.
    }
  }
}
