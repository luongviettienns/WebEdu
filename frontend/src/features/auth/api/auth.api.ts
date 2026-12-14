import {
  awaitWithAbort,
  clearPortalReadCache,
  fetchApi,
  isUnauthorizedError,
  purgeLegacyWebStorageTokens,
  type RequestOptions,
} from '@/lib/api-client';
import type { Role, UserStatus } from '@/types/user';
import { recordSessionActivity } from '@/features/auth/utils/session-activity';

export interface AuthUserDto {
  id: string;
  email: string;
  fullName: string;
  phone: string;
  roles: Role[];
  effectiveRole: Role;
  status: UserStatus;
  dateOfBirth?: string;
  assignedClass?: string;
  rememberMe?: boolean;
}

export interface RegisterStudentPayload {
  fullName: string;
  dateOfBirth: string; // YYYY-MM-DD
  phone: string;
  email: string;
  password: string;
  confirmPassword?: string;
  verificationCode?: string;
  guardianEmail?: string;
  guardianConsent?: boolean;
}

export interface SendVerificationCodeResponse {
  message: string;
  expiresInSeconds: number;
}

export interface RegisterStudentResponse {
  message: string;
  user: AuthUserDto;
}

export interface LoginPayload {
  email: string;
  password: string;
  rememberMe?: boolean;
}

export interface LoginResponse {
  expiresIn: number;
  redirectTo: string;
  user: AuthUserDto;
}

export interface ForgotPasswordResponse {
  message: string;
  cooldownSeconds: number;
}

export interface ResetPasswordPayload {
  token: string;
  newPassword: string;
  confirmPassword?: string;
}

// ============================================================================
// Authentication APIs (/auth/*)
// ============================================================================

export async function sendVerificationCode(
  email: string,
  options?: RequestOptions,
): Promise<SendVerificationCodeResponse> {
  return fetchApi<SendVerificationCodeResponse>('/auth/send-verification-code', {
    method: 'POST',
    body: JSON.stringify({ email }),
    ...options,
  });
}

export async function registerStudent(
  payload: RegisterStudentPayload,
): Promise<RegisterStudentResponse> {
  return fetchApi<RegisterStudentResponse>('/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

let activeLogoutRedirect: string | null = null;

export function setActiveLogoutRedirect(url: string | null): void {
  activeLogoutRedirect = url;
}

export function getActiveLogoutRedirect(): string | null {
  return activeLogoutRedirect;
}

let inFlightCurrentUser: Promise<AuthUserDto> | null = null;
let recentCurrentUser: { user: AuthUserDto; fetchedAt: number } | null = null;
let currentUserCacheEpoch = 0;
const CURRENT_USER_DEDUPE_MS = 1_500;

export function clearCurrentUserCache(): void {
  currentUserCacheEpoch += 1;
  inFlightCurrentUser = null;
  recentCurrentUser = null;
  clearPortalReadCache();
}

export async function loginWithEmail(
  payload: LoginPayload,
): Promise<LoginResponse> {
  activeLogoutRedirect = null;
  clearCurrentUserCache();
  purgeLegacyWebStorageTokens();
  const result = await fetchApi<LoginResponse>('/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  recordSessionActivity(result.user.id);
  return result;
}

export async function getCurrentUser(
  options?: RequestOptions & { fresh?: boolean },
): Promise<AuthUserDto> {
  const now = Date.now();
  if (!options?.fresh && recentCurrentUser && now - recentCurrentUser.fetchedAt < CURRENT_USER_DEDUPE_MS) {
    return awaitWithAbort(Promise.resolve(recentCurrentUser.user), options?.signal);
  }
  let promise = !options?.fresh ? inFlightCurrentUser : null;
  if (!promise) {
    const epochAtStart = currentUserCacheEpoch;
    const requestPromise = fetchApi<AuthUserDto>('/auth/me', {
      method: 'GET',
    })
      .then((user) => {
        if (epochAtStart === currentUserCacheEpoch) {
          recentCurrentUser = { user, fetchedAt: Date.now() };
        }
        return user;
      })
      .catch((error) => {
        if (epochAtStart === currentUserCacheEpoch) {
          recentCurrentUser = null;
        }
        throw error;
      })
      .finally(() => {
        if (inFlightCurrentUser === requestPromise) {
          inFlightCurrentUser = null;
        }
      });
    inFlightCurrentUser = requestPromise;
    promise = requestPromise;
  }
  return awaitWithAbort(promise, options?.signal);
}

/** Prefetches `/auth/me` before React finishes hydrating so portal routes avoid hydration-to-fetch lag. */
export function preloadCurrentUser(): void {
  if (typeof window === 'undefined') return;
  if (!/^\/(admin|teacher|student|superadmin|profile|support)\b/.test(window.location.pathname)) return;
  void getCurrentUser().catch(() => undefined);
}

export async function logoutUser(): Promise<void> {
  try {
    await fetchApi<void>('/auth/logout', {
      method: 'POST',
    });
  } catch (error) {
    if (!isUnauthorizedError(error)) throw error;
  }
  clearCurrentUserCache();
  purgeLegacyWebStorageTokens();
}

export async function requestPasswordReset(
  email: string,
): Promise<ForgotPasswordResponse> {
  return fetchApi<ForgotPasswordResponse>('/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export async function resetPassword(
  payload: ResetPasswordPayload,
): Promise<{ message: string }> {
  return fetchApi<{ message: string }>('/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
