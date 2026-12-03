import { expect, test } from '@playwright/test';
import {
  ApiClientError,
  PORTAL_FRESH_DEDUPE_MS,
  PORTAL_SWR_TTL_MS,
  awaitWithAbort,
  clearPortalReadCache,
  extractErrorMessage,
  fetchApi,
  fetchPortalCached,
  peekPortalCache,
} from './api-client';
import { clearCurrentUserCache, getCurrentUser } from '@/features/auth/api/auth.api';
import { listClasses } from '@/features/classes/api/classes.api';
import { getAiGradingConfig } from '@/features/system-settings/api/system-settings.api';

test.describe('API request dedupe & abort helper', () => {
  test('awaitWithAbort rejects immediately when caller aborts without rejecting the shared promise', async () => {
    const controller = new AbortController();
    let resolveShared!: (val: string) => void;
    const shared = new Promise<string>((resolve) => {
      resolveShared = resolve;
    });

    const caller1 = awaitWithAbort(shared, controller.signal);
    const caller2 = awaitWithAbort(shared);
    controller.abort();

    await expect(caller1).rejects.toThrow(/aborted/i);
    resolveShared('ok');
    await expect(caller2).resolves.toBe('ok');
  });

  test('getCurrentUser deduplicates in-flight & short-TTL calls while allowing fresh bypass', async () => {
    const origFetch = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = (async () => {
      calls += 1;
      return new Response(JSON.stringify({
        id: 'u1',
        email: 'a@webedu.vn',
        fullName: 'User',
        phone: '0900000000',
        roles: ['ADMIN'],
        effectiveRole: 'ADMIN',
        status: 'ACTIVE',
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }) as typeof fetch;

    try {
      clearCurrentUserCache();
      const c1 = new AbortController();
      const [r1, r2] = await Promise.all([
        getCurrentUser({ signal: c1.signal }),
        getCurrentUser(),
      ]);
      expect(r1.id).toBe('u1');
      expect(r2.id).toBe('u1');
      expect(calls).toBe(1);

      const r3 = await getCurrentUser({ fresh: true });
      expect(r3.id).toBe('u1');
      expect(calls).toBe(2);
    } finally {
      clearCurrentUserCache();
      globalThis.fetch = origFetch;
    }
  });

  test('listClasses deduplicates StrictMode double-mounts even if first caller aborts', async () => {
    const origFetch = globalThis.fetch;
    let calls = 0;
    let releaseFetch!: () => void;
    const barrier = new Promise<void>((resolve) => {
      releaseFetch = resolve;
    });
    globalThis.fetch = (async () => {
      calls += 1;
      await barrier;
      return new Response(JSON.stringify({ items: [], total: 0, page: 1, limit: 20 }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;

    try {
      clearPortalReadCache();
      const c1 = new AbortController();
      const first = listClasses({}, { signal: c1.signal });
      c1.abort();
      const second = listClasses({});
      releaseFetch();

      await expect(first).rejects.toThrow(/aborted/i);
      await expect(second).resolves.toEqual({ items: [], total: 0, page: 1, limit: 20 });
      expect(calls).toBe(1);
    } finally {
      clearPortalReadCache();
      globalThis.fetch = origFetch;
    }
  });

  test('listClasses dropdown and getAiGradingConfig deduplicate duplicate mounts', async () => {
    const origFetch = globalThis.fetch;
    const urls: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      urls.push(String(input));
      return new Response(JSON.stringify({ items: [], total: 0, page: 1, limit: 100 }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;

    try {
      clearPortalReadCache();
      await Promise.all([
        listClasses({ limit: 100 }),
        listClasses({ limit: 100 }),
        getAiGradingConfig(),
        getAiGradingConfig(),
      ]);
      expect(urls).toEqual(['/api/v1/classes?limit=100', '/api/v1/system-settings/ai-grading']);
    } finally {
      clearPortalReadCache();
      globalThis.fetch = origFetch;
    }
  });

  test('fetchPortalCached deduplicates 2.5s window, keeps 30s SWR seed, and evicts oldest beyond LRU 40', async () => {
    const origFetch = globalThis.fetch;
    const origNow = Date.now;
    const hadWindow = 'window' in globalThis;
    const origWindow = (globalThis as { window?: unknown }).window;
    let fakeNow = 1_000_000;
    let calls = 0;

    if (!hadWindow) {
      Object.defineProperty(globalThis, 'window', { value: {}, configurable: true, writable: true });
    }
    Date.now = () => fakeNow;
    globalThis.fetch = (async () => {
      calls += 1;
      return new Response(JSON.stringify({ version: calls }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;

    try {
      clearPortalReadCache();
      const first = await fetchPortalCached<{ version: number }>('/students?page=1&limit=20');
      expect(first.version).toBe(1);
      expect(peekPortalCache<{ version: number }>('/students?page=1&limit=20')).toEqual({ version: 1 });

      // Within 2.5s fresh dedupe window -> returns cached value without network request.
      fakeNow += PORTAL_FRESH_DEDUPE_MS - 500;
      const deduped = await fetchPortalCached<{ version: number }>('/students?page=1&limit=20');
      expect(deduped.version).toBe(1);
      expect(calls).toBe(1);

      // Past 2.5s but under 30s SWR TTL -> peekPortalCache still returns warm seed, fetchPortalCached revalidates.
      fakeNow += 1_000;
      expect(peekPortalCache<{ version: number }>('/students?page=1&limit=20')).toEqual({ version: 1 });
      const revalidated = await fetchPortalCached<{ version: number }>('/students?page=1&limit=20');
      expect(revalidated.version).toBe(2);
      expect(peekPortalCache<{ version: number }>('/students?page=1&limit=20')).toEqual({ version: 2 });

      // Bounded LRU cap (40 entries): writing 41 more entries evicts the earliest key.
      for (let i = 0; i < 40; i += 1) {
        await fetchPortalCached<{ version: number }>(`/students?lru=${i}`);
      }
      expect(peekPortalCache('/students?page=1&limit=20')).toBeUndefined();

      // Past 30s TTL -> peekPortalCache returns undefined.
      fakeNow += PORTAL_SWR_TTL_MS + 1;
      expect(peekPortalCache('/students?lru=39')).toBeUndefined();
    } finally {
      clearPortalReadCache();
      Date.now = origNow;
      globalThis.fetch = origFetch;
      if (!hadWindow) {
        Reflect.deleteProperty(globalThis, 'window');
      } else {
        Object.defineProperty(globalThis, 'window', { value: origWindow, configurable: true, writable: true });
      }
    }
  });

  test('fetchApi non-GET mutation and 401 clear portal cache and ignore stale pre-mutation in-flight GET', async () => {
    const origFetch = globalThis.fetch;
    const hadWindow = 'window' in globalThis;
    const origWindow = (globalThis as { window?: unknown }).window;
    if (!hadWindow) {
      Object.defineProperty(globalThis, 'window', { value: {}, configurable: true, writable: true });
    }

    let releaseSlowGet!: () => void;
    const slowBarrier = new Promise<void>((resolve) => {
      releaseSlowGet = resolve;
    });
    let step = 0;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/classes') && (init?.method ?? 'GET') === 'GET') {
        step += 1;
        if (step === 1) {
          return new Response(JSON.stringify({ tag: 'initial' }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }
        if (step === 2) {
          await slowBarrier;
          return new Response(JSON.stringify({ tag: 'stale-inflight' }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({ tag: 'fresh' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.endsWith('/teachers') && init?.method === 'POST') {
        return new Response(JSON.stringify({ id: 't1' }), {
          status: 201,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ title: 'Unauthorized', status: 401 }), {
        status: 401,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;

    try {
      clearPortalReadCache();
      await fetchPortalCached('/classes');
      expect(peekPortalCache('/classes')).toEqual({ tag: 'initial' });

      // Start a slow fresh GET before a POST mutation finishes.
      const staleGetPromise = fetchPortalCached('/classes', { fresh: true });
      await fetchApi('/teachers', { method: 'POST', body: JSON.stringify({ fullName: 'A' }) });
      expect(peekPortalCache('/classes')).toBeUndefined();

      releaseSlowGet();
      await staleGetPromise;
      // Stale pre-mutation GET must NOT overwrite the invalidated cache.
      expect(peekPortalCache('/classes')).toBeUndefined();

      // Re-populate cache, then trigger 401 -> cache cleared.
      await fetchPortalCached('/classes');
      expect(peekPortalCache('/classes')).toEqual({ tag: 'fresh' });
      await expect(fetchApi('/protected', { method: 'GET' })).rejects.toThrow();
      expect(peekPortalCache('/classes')).toBeUndefined();
    } finally {
      clearPortalReadCache();
      globalThis.fetch = origFetch;
      if (!hadWindow) {
        Reflect.deleteProperty(globalThis, 'window');
      } else {
        Object.defineProperty(globalThis, 'window', { value: origWindow, configurable: true, writable: true });
      }
    }
  });

  test('extractErrorMessage hides raw English validation and network errors', () => {
    const rawValidation = new ApiClientError(400, {
      type: 'about:blank',
      title: 'Bad Request',
      status: 400,
      detail: 'Request validation failed',
      instance: '/system-settings/users',
      invalidParams: ['property status should not exist'],
    });
    expect(extractErrorMessage(rawValidation, 'Không thể tạo tài khoản')).toBe(
      'Không thể tạo tài khoản',
    );

    const viValidation = new ApiClientError(400, {
      type: 'about:blank',
      title: 'Bad Request',
      status: 400,
      detail: 'Request validation failed',
      instance: '/system-settings/users',
      invalidParams: ['Số điện thoại không hợp lệ'],
    });
    expect(extractErrorMessage(viValidation, 'Không thể tạo tài khoản')).toBe(
      'Số điện thoại không hợp lệ',
    );

    const forbidden = new ApiClientError(403, {
      type: 'about:blank',
      title: 'Forbidden',
      status: 403,
      detail: 'Forbidden resource',
      instance: '/system-settings/users',
    });
    expect(extractErrorMessage(forbidden)).toBe('Bạn không có quyền thực hiện thao tác này.');

    expect(extractErrorMessage(new TypeError('Failed to fetch'))).toBe(
      'Không thể kết nối tới máy chủ. Vui lòng kiểm tra mạng và thử lại.',
    );
  });

  test('fetchPortalCached prevents slow older GET from overwriting newer fresh: true cache entry', async () => {
    const origFetch = globalThis.fetch;
    let resolveFirst!: (res: Response) => void;
    let callIdx = 0;
    globalThis.fetch = (() => {
      callIdx += 1;
      if (callIdx === 1) {
        return new Promise<Response>((res) => {
          resolveFirst = res;
        });
      }
      return Promise.resolve(new Response(JSON.stringify({ version: 'new' }), { status: 200 }));
    }) as typeof globalThis.fetch;

    const hadWindow = Object.prototype.hasOwnProperty.call(globalThis, 'window');
    const origWindow = (globalThis as { window?: unknown }).window;
    Object.defineProperty(globalThis, 'window', { value: {}, configurable: true, writable: true });

    try {
      clearPortalReadCache();
      const firstPromise = fetchPortalCached<{ version: string }>('/support/tickets');
      const freshResult = await fetchPortalCached<{ version: string }>('/support/tickets', {
        fresh: true,
      });
      expect(freshResult).toEqual({ version: 'new' });

      resolveFirst(new Response(JSON.stringify({ version: 'stale' }), { status: 200 }));
      await firstPromise;
      expect(peekPortalCache('/support/tickets')).toEqual({ version: 'new' });
    } finally {
      clearPortalReadCache();
      globalThis.fetch = origFetch;
      if (!hadWindow) {
        Reflect.deleteProperty(globalThis, 'window');
      } else {
        Object.defineProperty(globalThis, 'window', { value: origWindow, configurable: true, writable: true });
      }
    }
  });
});
