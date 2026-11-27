import { describe, it, expect, vi } from 'vitest';
import type { Reflector } from '@nestjs/core';
import type { ThrottlerModuleOptions, ThrottlerStorage } from '@nestjs/throttler';
import { UserOrIpThrottlerGuard } from './user-or-ip-throttler.guard.js';

class TestableUserOrIpThrottlerGuard extends UserOrIpThrottlerGuard {
  exposeTracker(req: Record<string, unknown>): Promise<string> {
    return this.getTracker(req);
  }
}

describe('UserOrIpThrottlerGuard', () => {
  const guard = new TestableUserOrIpThrottlerGuard(
    {} as ThrottlerModuleOptions,
    {} as ThrottlerStorage,
    {} as Reflector,
  );

  it('tracks authenticated requests independently by user.id so shared Wi-Fi users never collide', async () => {
    await expect(
      guard.exposeTracker({ user: { id: 'student-1' }, ip: '203.0.113.10' }),
    ).resolves.toBe('user:student-1');
    await expect(
      guard.exposeTracker({ user: { id: 'student-2' }, ip: '203.0.113.10' }),
    ).resolves.toBe('user:student-2');
  });

  it('falls back to normalized client IP when request is unauthenticated or user.id is missing', async () => {
    vi.spyOn(Object, 'keys');
    await expect(
      guard.exposeTracker({ ip: '::ffff:203.0.113.10' }),
    ).resolves.toBe('ip:203.0.113.10');
    await expect(
      guard.exposeTracker({ user: { id: '   ' }, socket: { remoteAddress: '10.0.0.5' } }),
    ).resolves.toBe('ip:10.0.0.5');
    vi.restoreAllMocks();
  });
});
