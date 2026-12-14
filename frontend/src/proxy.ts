import { NextResponse, type NextRequest } from 'next/server';
import { getDefaultRouteForRole } from '@/features/auth/roles';
import { X_ROBOTS_NOINDEX_HEADER } from '@/lib/seo';
import type { Role } from '@/types/user';

const AUTH_COOKIE_NAME = 'webedu_access_token';
const VALID_ROLES = new Set<Role>(['SUPERADMIN', 'ADMIN', 'TEACHER', 'STUDENT']);
const BACKEND_ORIGIN = (process.env.BACKEND_ORIGIN || 'http://127.0.0.1:3001').replace(/\/+$/, '');

export function isTokenStructurallyValid(rawToken?: string): boolean {
  if (!rawToken || !rawToken.trim()) {
    return false;
  }
  const parts = rawToken.trim().split('.');
  if (parts.length !== 3 || parts.some((part) => part.length === 0)) {
    return false;
  }
  try {
    const base64 = parts[1]!.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const json = atob(padded);
    const payload = JSON.parse(json) as { sub?: unknown; exp?: unknown };
    if (typeof payload.sub !== 'string' || !payload.sub) {
      return false;
    }
    if (typeof payload.exp !== 'number' || payload.exp * 1000 <= Date.now()) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function resolveEntrySessionRedirect(
  token: string,
  fetchImpl: typeof fetch = fetch,
  backendOrigin = BACKEND_ORIGIN,
): Promise<{ redirectTo: string | null; clearSetCookie: string | null }> {
  try {
    const res = await fetchImpl(`${backendOrigin}/api/v1/auth/me`, {
      method: 'GET',
      headers: {
        cookie: `${AUTH_COOKIE_NAME}=${token}`,
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(2_000),
    });

    if (res.ok) {
      const data = (await res.json()) as { effectiveRole?: unknown };
      if (typeof data.effectiveRole === 'string' && VALID_ROLES.has(data.effectiveRole as Role)) {
        return {
          redirectTo: getDefaultRouteForRole(data.effectiveRole as Role),
          clearSetCookie: null,
        };
      }
      return { redirectTo: null, clearSetCookie: null };
    }

    if (res.status === 401 || res.status === 403) {
      return {
        redirectTo: null,
        clearSetCookie: res.headers.get('set-cookie'),
      };
    }

    return { redirectTo: null, clearSetCookie: null };
  } catch {
    return { redirectTo: null, clearSetCookie: null };
  }
}

/**
 * Route guard for entry routes (`/`, `/login`) and protected Portal routes.
 * - Redirects authenticated users away from `/` and `/login` to their default portal route.
 * - Redirects unauthenticated or clearly expired sessions on portal routes to `/login`
 *   before rendering client portal UI (eliminating auth redirect flicker).
 * Authoritative RBAC & tokenVersion checks remain on the NestJS backend.
 */
export async function proxy(request: NextRequest): Promise<NextResponse> {
  const token = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  const pathname = request.nextUrl.pathname;

  if (pathname === '/' || pathname === '/login') {
    if (!isTokenStructurallyValid(token)) {
      return pathname === '/'
        ? NextResponse.redirect(new URL('/login', request.url))
        : NextResponse.next();
    }

    const { redirectTo, clearSetCookie } = await resolveEntrySessionRedirect(token!);
    if (redirectTo) {
      const res = NextResponse.redirect(new URL(redirectTo, request.url));
      res.headers.set('Cache-Control', 'private, no-store');
      return res;
    }

    const res =
      pathname === '/'
        ? NextResponse.redirect(new URL('/login', request.url))
        : NextResponse.next();
    if (clearSetCookie) {
      res.headers.append('set-cookie', clearSetCookie);
      res.headers.set('Cache-Control', 'private, no-store');
    }
    return res;
  }

  if (!isTokenStructurallyValid(token)) {
    const loginUrl = new URL('/login', request.url);
    const redirectResponse = NextResponse.redirect(loginUrl);
    redirectResponse.headers.set('X-Robots-Tag', X_ROBOTS_NOINDEX_HEADER);
    return redirectResponse;
  }

  const response = NextResponse.next();
  response.headers.set('X-Robots-Tag', X_ROBOTS_NOINDEX_HEADER);
  return response;
}

export const config = {
  matcher: [
    '/',
    '/login',
    '/admin',
    '/admin/:path*',
    '/teacher',
    '/teacher/:path*',
    '/student',
    '/student/:path*',
    '/superadmin',
    '/superadmin/:path*',
    '/profile',
    '/profile/:path*',
    '/support',
    '/support/:path*',
  ],
};
