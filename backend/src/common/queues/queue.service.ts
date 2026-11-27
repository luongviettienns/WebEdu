import { HttpException, Inject, Injectable, Logger, OnModuleDestroy, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  Queue,
  QueueEvents,
  Worker,
  type ConnectionOptions,
  type Job,
  type JobsOptions,
  type Processor,
} from 'bullmq';
import { parseRedisConnection, type ParsedRedisConnection } from '../redis/redis-scripts.util.js';
import { RedisService } from '../redis/redis.service.js';

export const QUEUE_TEST_FACTORY = 'QUEUE_TEST_FACTORY';

export interface QueueRuntimeFactory {
  createQueue(name: string, connection: ConnectionOptions): Queue;
  createWorker<TData, TResult>(
    name: string,
    processor: Processor<TData, TResult>,
    options: { connection: ConnectionOptions; concurrency?: number },
  ): Worker<TData, TResult>;
  createQueueEvents(name: string, connection: ConnectionOptions): QueueEvents;
}

export type RpcOutcome<TResult> =
  | { ok: true; value: TResult }
  | { ok: false; status: number; response: string | Record<string, unknown> };

const defaultQueueFactory: QueueRuntimeFactory = {
  createQueue: (name, connection) =>
    new Queue(name, {
      connection,
      defaultJobOptions: {
        removeOnComplete: 50,
        removeOnFail: 100,
      },
    }),
  createWorker: (name, processor, options) => new Worker(name, processor, options),
  createQueueEvents: (name, connection) => new QueueEvents(name, { connection }),
};

/** Thin BullMQ manager that registers queues/workers/schedulers and falls back gracefully without Redis. */
@Injectable()
export class QueueService implements OnModuleDestroy {
  private readonly logger = new Logger(QueueService.name);
  private readonly parsedConnection: ParsedRedisConnection | null;
  private readonly enabledFlag: boolean;
  private readonly factory: QueueRuntimeFactory;
  private readonly queues = new Map<string, Queue>();
  private readonly queueEvents = new Map<string, QueueEvents>();
  private readonly workers: Worker[] = [];
  private readonly namedHandlers = new Map<string, Map<string, (job: Job) => Promise<unknown>>>();

  constructor(
    @Optional() configService?: ConfigService,
    @Optional() private readonly redis?: RedisService,
    @Optional() @Inject(QUEUE_TEST_FACTORY) testFactory?: QueueRuntimeFactory,
  ) {
    const rawUrl = configService?.get<string>('REDIS_URL') ?? process.env.REDIS_URL ?? '';
    const rawEnabled =
      configService?.get<string>('BULLMQ_ENABLED') ?? process.env.BULLMQ_ENABLED ?? 'true';
    this.parsedConnection = rawUrl.trim() ? parseRedisConnection(rawUrl) : null;
    this.enabledFlag = rawEnabled.trim().toLowerCase() !== 'false';
    this.factory = testFactory ?? defaultQueueFactory;
  }

  /** Configured to run BullMQ (non-empty REDIS_URL and BULLMQ_ENABLED !== 'false'). */
  isConfigured(): boolean {
    return this.parsedConnection !== null && this.enabledFlag;
  }

  /** Configured AND Redis connection is currently ready to accept queue jobs. */
  isEnabled(): boolean {
    if (!this.isConfigured()) return false;
    return this.redis ? this.redis.isAvailable() : true;
  }

  private getProducerConnection(): ConnectionOptions {
    const sharedClient = this.redis?.getRawClient?.();
    if (sharedClient) return sharedClient as unknown as ConnectionOptions;
    return {
      ...this.parsedConnection!,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      connectTimeout: 2000,
    };
  }

  private getWorkerConnection(): ConnectionOptions {
    return {
      ...this.parsedConnection!,
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
    };
  }

  private getOrCreateQueue(queueName: string): Queue {
    let queue = this.queues.get(queueName);
    if (queue) return queue;
    queue = this.factory.createQueue(queueName, this.getProducerConnection());
    queue.on('error', (err: Error) => {
      this.logger.warn(`BullMQ queue "${queueName}" error: ${err.message}`);
    });
    this.queues.set(queueName, queue);
    return queue;
  }

  private getOrCreateQueueEvents(queueName: string): QueueEvents {
    let events = this.queueEvents.get(queueName);
    if (events) return events;
    events = this.factory.createQueueEvents(queueName, this.getWorkerConnection());
    events.on('error', (err: Error) => {
      this.logger.warn(`BullMQ QueueEvents "${queueName}" error: ${err.message}`);
    });
    this.queueEvents.set(queueName, events);
    return events;
  }

  registerWorker<TData, TResult>(
    queueName: string,
    processor: (job: Job<TData, TResult>) => Promise<TResult>,
    options?: { concurrency?: number },
  ): Worker<TData, TResult> | null {
    if (!this.isEnabled()) return null;
    this.getOrCreateQueue(queueName);
    const worker = this.factory.createWorker<TData, TResult>(queueName, processor, {
      connection: this.getWorkerConnection(),
      concurrency: options?.concurrency ?? 2,
    });
    worker.on('error', (err: Error) => {
      this.logger.warn(`BullMQ worker "${queueName}" error: ${err.message}`);
    });
    this.workers.push(worker as unknown as Worker);
    return worker;
  }

  /** Shares a single BullMQ Worker per queue and routes jobs by job.name to registered handlers. */
  registerNamedWorkerHandler<TData, TResult>(
    queueName: string,
    jobName: string,
    handler: (job: Job<TData, TResult>) => Promise<TResult>,
    options?: { concurrency?: number },
  ): boolean {
    if (!this.isEnabled()) return false;
    let map = this.namedHandlers.get(queueName);
    const shouldCreateWorker = !map;
    if (!map) {
      map = new Map<string, (job: Job) => Promise<unknown>>();
      this.namedHandlers.set(queueName, map);
    }
    map.set(jobName, handler as (job: Job) => Promise<unknown>);
    if (shouldCreateWorker) {
      this.registerWorker(
        queueName,
        async (job) => {
          const fn = map!.get(job.name);
          if (!fn) {
            throw new Error(`No handler registered for job "${job.name}" on "${queueName}"`);
          }
          return fn(job);
        },
        options,
      );
    }
    return true;
  }

  async enqueue<TData>(
    queueName: string,
    jobName: string,
    data: TData,
    opts?: JobsOptions,
  ): Promise<boolean> {
    if (!this.isEnabled()) return false;
    try {
      const queue = this.getOrCreateQueue(queueName);
      await queue.add(jobName, data, opts);
      return true;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Failed to enqueue "${jobName}" on "${queueName}": ${msg}`);
      return false;
    }
  }

  async enqueueAndWait<TData, TResult>(
    queueName: string,
    jobName: string,
    data: TData,
    waitTimeoutMs: number,
    opts?: JobsOptions,
  ): Promise<TResult> {
    const queue = this.getOrCreateQueue(queueName);
    const events = this.getOrCreateQueueEvents(queueName);
    const job = await queue.add(jobName, data, opts);
    return (await job.waitUntilFinished(events, waitTimeoutMs)) as TResult;
  }

  registerRpcWorker<TData, TResult>(
    queueName: string,
    handler: (data: TData) => Promise<TResult>,
    options?: { concurrency?: number },
  ): Worker<TData, RpcOutcome<TResult>> | null {
    return this.registerWorker<TData, RpcOutcome<TResult>>(
      queueName,
      async (job) => {
        try {
          return { ok: true, value: await handler(job.data) };
        } catch (err) {
          if (err instanceof HttpException) {
            return {
              ok: false,
              status: err.getStatus(),
              response: err.getResponse() as string | Record<string, unknown>,
            };
          }
          throw err;
        }
      },
      options,
    );
  }

  async enqueueRpc<TData, TResult>(
    queueName: string,
    jobName: string,
    data: TData,
    waitTimeoutMs: number,
    opts?: JobsOptions,
  ): Promise<TResult> {
    const outcome = await this.enqueueAndWait<TData, RpcOutcome<TResult>>(
      queueName,
      jobName,
      data,
      waitTimeoutMs,
      opts,
    );
    if (!outcome.ok) {
      throw new HttpException(outcome.response, outcome.status);
    }
    return outcome.value;
  }

  async upsertRepeatableJob<TData>(
    queueName: string,
    schedulerId: string,
    everyMs: number,
    jobName: string,
    data: TData,
  ): Promise<boolean> {
    if (!this.isEnabled()) return false;
    try {
      const queue = this.getOrCreateQueue(queueName);
      await queue.upsertJobScheduler(schedulerId, { every: everyMs }, { name: jobName, data });
      return true;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Failed to register scheduler "${schedulerId}" on "${queueName}": ${msg}`);
      return false;
    }
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.allSettled([
      ...this.workers.map((w) => w.close()),
      ...Array.from(this.queueEvents.values()).map((qe) => qe.close()),
      ...Array.from(this.queues.values()).map((q) => q.close()),
    ]);
    this.workers.length = 0;
    this.queueEvents.clear();
    this.queues.clear();
    this.namedHandlers.clear();
  }
}
