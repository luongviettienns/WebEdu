import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';
import { resolveClientIp } from '../auth/auth-rate-limit.util.js';

@Injectable()
export class UserOrIpThrottlerGuard extends ThrottlerGuard {
  protected override async getTracker(req: Record<string, unknown>): Promise<string> {
    const user = req.user as { id?: unknown } | undefined;
    if (typeof user?.id === 'string' && user.id.trim().length > 0) {
      return `user:${user.id}`;
    }
    return `ip:${resolveClientIp(req as unknown as Request)}`;
  }
}
