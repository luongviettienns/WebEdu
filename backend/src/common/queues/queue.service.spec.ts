import { BadRequestException, HttpException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { Job, Queue, QueueEvents, Worker } from 'bullmq';
import { describe, expect, it, vi } from 'vitest';
import type { RedisService } from '../redis/redis.service.js';
import { QueueService, type QueueRuntimeFactory, type RpcOutcome } from './queue.service.js';

function createConfig(values: Record<string, string | undefined>): ConfigService {
  return { get: (key: string) => values[key] } as unknown as ConfigService;
}

describe('QueueService', () => {
  it('stays disabled gracefully when REDIS_URL is absent or BULLMQ_ENABLED=false', async () => {
    const prevUrl = process.env.REDIS_URL;
    delete process.env.REDIS_URL;
    try {
      const disabled = new QueueService(createConfig({ REDIS_URL: '' }));
      expect(disabled.isConfigured()).toBe(false);
      expect(disabled.isEnabled()).toBe(false);
      expect(disabled.registerWorker('q', async () => 'ok')).toBeNull();
      await expect(disabled.enqueue('q', 'job', {})).resolves.toBe(false);
      await expect(disabled.upsertRepeatableJob('q', 'sched', 1000, 'job', {})).resolves.toBe(
        false,
      );

      const optedOut = new QueueService(
        createConfig({ REDIS_URL: 'redis://localhost:6379', BULLMQ_ENABLED: 'false' }),
      );
      expect(optedOut.isConfigured()).toBe(false);
    } finally {
      if (prevUrl !== undefined) process.env.REDIS_URL = prevUrl;
    }
  });

  it('registers workers, enqueues jobs, waits for results, schedules repeatables, and closes cleanly', async () => {
    const queueClose = vi.fn().mockResolvedValue(undefined);
    const workerClose = vi.fn().mockResolvedValue(undefined);
    const eventsClose = vi.fn().mockResolvedValue(undefined);
    const waitUntilFinished = vi.fn().mockResolvedValue({ ok: true, count: 2 });

    const mockQueue = {
      on: vi.fn(),
      add: vi.fn().mockResolvedValue({ waitUntilFinished }),
      upsertJobScheduler: vi.fn().mockResolvedValue({ id: 'sched-1' }),
      close: queueClose,
    } as unknown as Queue;
    const mockWorker = { on: vi.fn(), close: workerClose } as unknown as Worker;
    const mockEvents = { on: vi.fn(), close: eventsClose } as unknown as QueueEvents;

    const factory: QueueRuntimeFactory = {
      createQueue: vi.fn().mockReturnValue(mockQueue),
      createWorker: vi.fn().mockReturnValue(mockWorker),
      createQueueEvents: vi.fn().mockReturnValue(mockEvents),
    };
    const redis = { isAvailable: vi.fn().mockReturnValue(true) } as unknown as RedisService;

    const service = new QueueService(
      createConfig({ REDIS_URL: 'redis://localhost:6379', BULLMQ_ENABLED: 'true' }),
      redis,
      factory,
    );

    expect(service.isConfigured()).toBe(true);
    expect(service.isEnabled()).toBe(true);

    const worker = service.registerWorker('webedu-mail', async () => 'done', { concurrency: 3 });
    expect(worker).toBe(mockWorker);
    await expect(service.enqueue('webedu-mail', 'send', { to: 'a@b.c' })).resolves.toBe(true);
    await expect(
      service.enqueueAndWait('webedu-mail', 'send', { to: 'a@b.c' }, 5000),
    ).resolves.toEqual({ ok: true, count: 2 });
    await expect(
      service.upsertRepeatableJob('webedu-notif-scheduler', 'due-soon-15m', 900_000, 'due-soon-scan', {
        trigger: 'scheduler',
      }),
    ).resolves.toBe(true);

    let sharedProcessor: ((job: Job<unknown, unknown>) => Promise<unknown>) | null = null;
    const createSharedWorker = vi.fn((_name, processor) => {
      sharedProcessor = processor as typeof sharedProcessor;
      return mockWorker;
    });
    const sharedFactory: QueueRuntimeFactory = {
      createQueue: vi.fn().mockReturnValue(mockQueue),
      createWorker: createSharedWorker,
      createQueueEvents: vi.fn().mockReturnValue(mockEvents),
    };
    const sharedService = new QueueService(
      createConfig({ REDIS_URL: 'redis://localhost:6379' }),
      redis,
      sharedFactory,
    );
    expect(
      sharedService.registerNamedWorkerHandler('webedu-notif-scheduler', 'job-a', async () => 'A'),
    ).toBe(true);
    expect(
      sharedService.registerNamedWorkerHandler('webedu-notif-scheduler', 'job-b', async () => 'B'),
    ).toBe(true);
    expect(createSharedWorker).toHaveBeenCalledTimes(1);
    await expect(sharedProcessor!({ name: 'job-a' } as Job<unknown, unknown>)).resolves.toBe('A');
    await expect(sharedProcessor!({ name: 'job-b' } as Job<unknown, unknown>)).resolves.toBe('B');

    await service.onModuleDestroy();
    expect(workerClose).toHaveBeenCalledTimes(1);
    expect(eventsClose).toHaveBeenCalledTimes(1);
    expect(queueClose).toHaveBeenCalledTimes(2);
  });

  it('wraps HttpExceptions in registerRpcWorker and rethrows them in enqueueRpc', async () => {
    let capturedProcessor: ((job: Job<{ fail: boolean }, RpcOutcome<string>>) => Promise<RpcOutcome<string>>) | null = null;
    const waitUntilFinished = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, value: 'ok' })
      .mockResolvedValueOnce({ ok: false, status: 400, response: { message: 'Invalid input' } });

    const mockQueue = {
      on: vi.fn(),
      add: vi.fn().mockResolvedValue({ waitUntilFinished }),
      close: vi.fn().mockResolvedValue(undefined),
    } as unknown as Queue;

    const factory: QueueRuntimeFactory = {
      createQueue: vi.fn().mockReturnValue(mockQueue),
      createWorker: vi.fn((_name, processor) => {
        capturedProcessor = processor as typeof capturedProcessor;
        return { on: vi.fn(), close: vi.fn().mockResolvedValue(undefined) } as unknown as Worker;
      }),
      createQueueEvents: vi.fn().mockReturnValue({ on: vi.fn(), close: vi.fn().mockResolvedValue(undefined) } as unknown as QueueEvents),
    };
    const redis = { isAvailable: vi.fn().mockReturnValue(true) } as unknown as RedisService;
    const service = new QueueService(createConfig({ REDIS_URL: 'redis://localhost:6379' }), redis, factory);

    service.registerRpcWorker<{ fail: boolean }, string>('rpc-q', async (data) => {
      if (data.fail) throw new BadRequestException('Invalid input');
      return 'ok';
    });

    expect(capturedProcessor).not.toBeNull();
    await expect(capturedProcessor!({ data: { fail: false } } as Job<{ fail: boolean }, RpcOutcome<string>>)).resolves.toEqual({ ok: true, value: 'ok' });
    await expect(capturedProcessor!({ data: { fail: true } } as Job<{ fail: boolean }, RpcOutcome<string>>)).resolves.toMatchObject({ ok: false, status: 400 });

    await expect(service.enqueueRpc('rpc-q', 'run', { fail: false }, 5000)).resolves.toBe('ok');
    await expect(service.enqueueRpc('rpc-q', 'run', { fail: true }, 5000)).rejects.toBeInstanceOf(HttpException);
  });

  it('falls back gracefully when enqueue throws or Redis is not ready', async () => {
    const mockQueue = {
      on: vi.fn(),
      add: vi.fn().mockRejectedValue(new Error('ECONNREFUSED')),
      close: vi.fn().mockResolvedValue(undefined),
    } as unknown as Queue;
    const factory: QueueRuntimeFactory = {
      createQueue: vi.fn().mockReturnValue(mockQueue),
      createWorker: vi.fn(),
      createQueueEvents: vi.fn(),
    };
    const redisNotReady = { isAvailable: vi.fn().mockReturnValue(false) } as unknown as RedisService;
    const serviceDown = new QueueService(
      createConfig({ REDIS_URL: 'redis://localhost:6379' }),
      redisNotReady,
      factory,
    );
    expect(serviceDown.isEnabled()).toBe(false);
    await expect(serviceDown.enqueue('q', 'job', {})).resolves.toBe(false);

    const redisReady = { isAvailable: vi.fn().mockReturnValue(true) } as unknown as RedisService;
    const serviceReady = new QueueService(
      createConfig({ REDIS_URL: 'redis://localhost:6379' }),
      redisReady,
      factory,
    );
    await expect(serviceReady.enqueue('q', 'job', {})).resolves.toBe(false);
  });
});
