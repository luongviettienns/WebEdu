import { randomUUID } from 'node:crypto';
import {
  Injectable,
  Logger,
  Optional,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { PrismaService } from '../../../common/prisma/prisma.service.js';
import {
  NOTIFICATIONS_SCHEDULER_QUEUE,
  type NotificationTickJobData,
} from '../../../common/queues/queue.constants.js';
import { QueueService } from '../../../common/queues/queue.service.js';
import { RedisService } from '../../../common/redis/redis.service.js';

const CLEANUP_INTERVAL_MS = 60 * 60 * 1000;
const READ_RETENTION_MS = 90 * 24 * 60 * 60 * 1000;
const UNREAD_RETENTION_MS = 180 * 24 * 60 * 60 * 1000;
const RETENTION_LOCK_KEY = 'notif:lock:retention-cleanup';

export interface NotificationCleanupSummary {
  deletedRead: number;
  deletedUnread: number;
}

@Injectable()
export class NotificationMaintenanceService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationMaintenanceService.name);
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly redis?: RedisService,
    @Optional() private readonly queueService?: QueueService,
  ) {}

  onModuleInit(): void {
    if (this.queueService?.isEnabled()) {
      this.queueService.registerNamedWorkerHandler<NotificationTickJobData, NotificationCleanupSummary>(
        NOTIFICATIONS_SCHEDULER_QUEUE,
        'retention-cleanup',
        async () => this.runCleanupWithLock(),
        { concurrency: 1 },
      );
      void this.queueService.upsertRepeatableJob(
        NOTIFICATIONS_SCHEDULER_QUEUE,
        'retention-cleanup-1h',
        CLEANUP_INTERVAL_MS,
        'retention-cleanup',
        { trigger: 'scheduler' },
      );
      return;
    }

    this.timer = setInterval(() => {
      void this.runCleanupWithLock().catch((err: unknown) => {
        const reason = err instanceof Error ? err.message : String(err);
        this.logger.warn(`Scheduled notification retention cleanup failed: ${reason}`);
      });
    }, CLEANUP_INTERVAL_MS);
    this.timer.unref?.();
  }

  async runCleanupWithLock(): Promise<NotificationCleanupSummary> {
    const token = randomUUID();
    const lockAcquired = await this.redis?.acquireLock(RETENTION_LOCK_KEY, token, 60_000);
    if (lockAcquired === false) {
      return { deletedRead: 0, deletedUnread: 0 };
    }
    try {
      return await this.purgeExpiredNotifications();
    } finally {
      if (lockAcquired === true) {
        await this.redis?.releaseLock(RETENTION_LOCK_KEY, token);
      }
    }
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async purgeExpiredNotifications(
    now: Date = new Date(),
  ): Promise<NotificationCleanupSummary> {
    const readCutoff = new Date(now.getTime() - READ_RETENTION_MS);
    const unreadCutoff = new Date(now.getTime() - UNREAD_RETENTION_MS);

    const deletedRead = await this.prisma.$executeRaw`
      DELETE FROM "notifications"
      WHERE "id" IN (
        SELECT "id" FROM "notifications"
        WHERE "is_read" = true AND "created_at" < ${readCutoff}
        ORDER BY "created_at" ASC
        LIMIT 1000
      )
    `;

    const deletedUnread = await this.prisma.$executeRaw`
      DELETE FROM "notifications"
      WHERE "id" IN (
        SELECT "id" FROM "notifications"
        WHERE "is_read" = false AND "created_at" < ${unreadCutoff}
        ORDER BY "created_at" ASC
        LIMIT 1000
      )
    `;

    return {
      deletedRead: Number(deletedRead),
      deletedUnread: Number(deletedUnread),
    };
  }
}
