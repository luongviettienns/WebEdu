import { expect, test } from '@playwright/test';
import { NextRequest } from 'next/server';
import {
  isTokenStructurallyValid,
  proxy,
  resolveEntrySessionRedirect,
} from './proxy';
import { X_ROBOTS_NOINDEX_HEADER } from '@/lib/seo';

function makeJwt(payload: Record<string, unknown>): string {
  const encode = (obj: Record<string, unknown>) =>
    Buffer.from(JSON.stringify(obj), 'utf8').toString('base64url');
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(payload)}.sig`;
}

test.describe('proxy entry & portal session guard', () => {
  test('isTokenStructurallyValid validates JWT structure and exp', () => {
    const valid = makeJwt({ sub: 'u-1', exp: Math.floor(Date.now() / 1000) + 3600 });
    const expired = makeJwt({ sub: 'u-1', exp: Math.floor(Date.now() / 1000) - 10 });
    const missingSub = makeJwt({ exp: Math.floor(Date.now() / 1000) + 3600 });

    expect(isTokenStructurallyValid(valid)).toBe(true);
    expect(isTokenStructurallyValid(expired)).toBe(false);
    expect(isTokenStructurallyValid(missingSub)).toBe(false);
    expect(isTokenStructurallyValid('not-a-jwt')).toBe(false);
    expect(isTokenStructurallyValid(undefined)).toBe(false);
  });

  test('resolveEntrySessionRedirect maps valid roles and handles 401 / network errors', async () => {
    const roleCases: Array<['SUPERADMIN' | 'ADMIN' | 'TEACHER' | 'STUDENT', string]> = [
      ['SUPERADMIN', '/superadmin/settings'],
      ['ADMIN', '/admin/students'],
      ['TEACHER', '/teacher/overview'],
      ['STUDENT', '/student/overview'],
    ];

    for (const [role, expectedPath] of roleCases) {
      const result = await resolveEntrySessionRedirect(
        'tok',
        async () =>
          new Response(JSON.stringify({ effectiveRole: role }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          }),
        'http://backend.local:3001',
      );
      expect(result).toEqual({ redirectTo: expectedPath, clearSetCookie: null });
    }

    const unauthorizedResult = await resolveEntrySessionRedirect(
      'tok',
      async () =>
        new Response(null, {
          status: 401,
          headers: { 'set-cookie': 'webedu_access_token=; Path=/; Max-Age=0' },
        }),
      'http://backend.local:3001',
    );
    expect(unauthorizedResult).toEqual({
      redirectTo: null,
      clearSetCookie: 'webedu_access_token=; Path=/; Max-Age=0',
    });

    const networkErrorResult = await resolveEntrySessionRedirect(
      'tok',
      async () => {
        throw new Error('ECONNREFUSED');
      },
      'http://backend.local:3001',
    );
    expect(networkErrorResult).toEqual({ redirectTo: null, clearSetCookie: null });
  });

  test('proxy routes unauthenticated `/` and `/login` without X-Robots-Tag and blocks portal routes with noindex', async () => {
    const rootRes = await proxy(new NextRequest('https://ghetramnihao.com/'));
    expect(rootRes.status).toBe(307);
    expect(rootRes.headers.get('location')).toBe('https://ghetramnihao.com/login');
    expect(rootRes.headers.get('x-robots-tag')).toBeNull();

    const loginRes = await proxy(new NextRequest('https://ghetramnihao.com/login'));
    expect(loginRes.status).toBe(200);
    expect(loginRes.headers.get('x-robots-tag')).toBeNull();

    const portalRes = await proxy(new NextRequest('https://ghetramnihao.com/admin/students'));
    expect(portalRes.status).toBe(307);
    expect(portalRes.headers.get('location')).toBe('https://ghetramnihao.com/login');
    expect(portalRes.headers.get('x-robots-tag')).toBe(X_ROBOTS_NOINDEX_HEADER);
  });
});
