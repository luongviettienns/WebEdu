'use client';

import { useRouter } from 'next/navigation';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { PortalGuardStatus } from '@/features/auth/components/AccessDeniedState';
import {
  AuthUserDto,
  clearCurrentUserCache,
  getActiveLogoutRedirect,
  getCurrentUser,
} from '@/features/auth/api/auth.api';
import { userHasAnyRole } from '@/features/auth/roles';
import { resolveSessionAuthErrorAction } from '@/features/auth/utils/session-error.util';
import {
  getMyProfile,
  UserProfileDto,
} from '@/features/profile/api/profile.api';
import {
  clearPortalReadCache,
  extractErrorMessage,
  purgeLegacyWebStorageTokens,
  type RequestOptions,
} from '@/lib/api-client';
import type { Role } from '@/types/user';

export const PORTAL_PROFILE_UPDATED_EVENT = 'webedu:portal-profile-updated';
export const PORTAL_IDENTITY_REFRESH_EVENT = 'webedu:portal-identity-refresh';
const FOCUS_RECHECK_MIN_INTERVAL_MS = 15_000;

export type PortalProfilePatch = Partial<Pick<AuthUserDto, 'fullName' | 'email' | 'phone'>>;

export function notifyPortalProfileUpdated(patch: PortalProfilePatch): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<PortalProfilePatch>(PORTAL_PROFILE_UPDATED_EVENT, { detail: patch }));
  }
}

export function notifyPortalIdentityRefresh(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(PORTAL_IDENTITY_REFRESH_EVENT));
  }
}

export interface PortalSessionState<TUser extends AuthUserDto> {
  status: PortalGuardStatus;
  user: TUser | null;
  errorMessage: string;
  setUser: React.Dispatch<React.SetStateAction<TUser | null>>;
  handleApiAuthError: (error: unknown) => boolean;
}

type SessionRequestOptions = RequestOptions & { fresh?: boolean };

function usePortalSessionBase<TUser extends AuthUserDto>(
  fetchSessionUser: (options?: SessionRequestOptions) => Promise<TUser>,
  allowedRoles?: readonly Role[],
  enabled = true,
): PortalSessionState<TUser> {
  const router = useRouter();
  const [status, setStatus] = useState<PortalGuardStatus>('checking');
  const [user, setUser] = useState<TUser | null>(null);
  const [errorMessage, setErrorMessage] = useState<string>('');
  const userRef = useRef<TUser | null>(null);
  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const handleApiAuthError = useCallback(
    (error: unknown): boolean => {
      const action = resolveSessionAuthErrorAction(error);
      if (action.kind === 'unauthorized') {
        clearCurrentUserCache();
        purgeLegacyWebStorageTokens();
        setStatus('unauthorized');
        if (!getActiveLogoutRedirect()) {
          router.replace(action.loginRedirect);
        }
        return true;
      }
      if (action.kind === 'forbidden') {
        setStatus('forbidden');
        return true;
      }
      return false;
    },
    [router],
  );

  useEffect(() => {
    if (!enabled) {
      return;
    }
    const controller = new AbortController();

    void (async () => {
      try {
        const current = await fetchSessionUser({ signal: controller.signal });
        if (controller.signal.aborted) return;

        setUser(current);
        if (
          allowedRoles &&
          allowedRoles.length > 0 &&
          !userHasAnyRole(current, allowedRoles)
        ) {
          setStatus('forbidden');
          return;
        }

        setStatus('authorized');
      } catch (error) {
        if (controller.signal.aborted) return;

        if (handleApiAuthError(error)) {
          return;
        }

        setErrorMessage(
          extractErrorMessage(
            error,
            'Không thể tải thông tin phiên làm việc. Vui lòng thử lại.',
          ),
        );
        setStatus('error');
      }
    })();

    let lastRecheckAt = Date.now();
    const recheckSession = async () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      const now = Date.now();
      if (now - lastRecheckAt < FOCUS_RECHECK_MIN_INTERVAL_MS) {
        return;
      }
      lastRecheckAt = now;
      try {
        const fresh = await fetchSessionUser({ fresh: true });
        if (controller.signal.aborted) return;
        const prev = userRef.current;
        if (!prev) {
          userRef.current = fresh;
          setUser(fresh);
          return;
        }
        const rolesOrAccessChanged =
          prev.id !== fresh.id ||
          prev.status !== fresh.status ||
          JSON.stringify(prev.roles) !== JSON.stringify(fresh.roles);
        if (rolesOrAccessChanged) {
          clearPortalReadCache();
          setStatus(
            allowedRoles && allowedRoles.length > 0 && !userHasAnyRole(fresh, allowedRoles)
              ? 'forbidden'
              : 'authorized',
          );
          userRef.current = fresh;
          setUser(fresh);
          return;
        }
        if (
          prev.fullName !== fresh.fullName ||
          prev.email !== fresh.email ||
          prev.phone !== fresh.phone
        ) {
          userRef.current = fresh;
          setUser(fresh);
        }
      } catch (err) {
        handleApiAuthError(err);
      }
    };

    const handleProfileUpdated = (event: Event) => {
      const patch = (event as CustomEvent<PortalProfilePatch>).detail;
      if (!patch) return;
      setUser((prev) => (prev ? { ...prev, ...patch } : prev));
    };

    const handleIdentityRefresh = () => {
      lastRecheckAt = 0;
      void recheckSession();
    };

    window.addEventListener('focus', recheckSession);
    document.addEventListener('visibilitychange', recheckSession);
    window.addEventListener(PORTAL_PROFILE_UPDATED_EVENT, handleProfileUpdated);
    window.addEventListener(PORTAL_IDENTITY_REFRESH_EVENT, handleIdentityRefresh);

    return () => {
      controller.abort();
      window.removeEventListener('focus', recheckSession);
      document.removeEventListener('visibilitychange', recheckSession);
      window.removeEventListener(PORTAL_PROFILE_UPDATED_EVENT, handleProfileUpdated);
      window.removeEventListener(PORTAL_IDENTITY_REFRESH_EVENT, handleIdentityRefresh);
    };
  }, [fetchSessionUser, allowedRoles, handleApiAuthError, enabled]);

  return {
    status,
    user,
    errorMessage,
    setUser,
    handleApiAuthError,
  };
}

export function usePortalIdentity(): PortalSessionState<AuthUserDto> {
  const fetchSessionUser = useCallback(
    (options?: SessionRequestOptions) => getCurrentUser(options),
    [],
  );
  return usePortalSessionBase(fetchSessionUser);
}

export const PortalSessionContext = createContext<PortalSessionState<AuthUserDto> | null>(null);

export function usePortalSession(allowedRoles?: readonly Role[]): PortalSessionState<AuthUserDto> {
  const session = useContext(PortalSessionContext);
  const [deniedUser, setDeniedUser] = useState<AuthUserDto | null>(null);
  const { user, handleApiAuthError: handleSessionError } = session ?? {};
  const handleApiAuthError = useCallback((error: unknown) => {
    if (!handleSessionError) return false;
    const action = resolveSessionAuthErrorAction(error);
    if (action.kind === 'forbidden') {
      setDeniedUser(user ?? null);
      return true;
    }
    return handleSessionError(error);
  }, [handleSessionError, user]);

  if (!session) throw new Error('Portal session provider is missing');
  const forbidden = session.user && (
    deniedUser === session.user ||
    (allowedRoles?.length && !userHasAnyRole(session.user, allowedRoles))
  );
  return {
    ...session,
    status: session.status === 'authorized' && forbidden ? 'forbidden' : session.status,
    handleApiAuthError,
  };
}

export function useProfileSession(
  allowedRoles?: readonly Role[],
): PortalSessionState<UserProfileDto> {
  const shellSession = useContext(PortalSessionContext);
  const shellBlocked = shellSession !== null && shellSession.status !== 'authorized';
  const fetchSessionUser = useCallback(
    (options?: RequestOptions) => getMyProfile(options),
    [],
  );
  const profileSession = usePortalSessionBase(fetchSessionUser, allowedRoles, !shellBlocked);
  if (shellBlocked && shellSession) {
    return {
      ...profileSession,
      status: shellSession.status,
      user: shellSession.status === 'unauthorized' ? null : profileSession.user,
      errorMessage: shellSession.errorMessage || profileSession.errorMessage,
    };
  }
  return profileSession;
}

export const usePortalProfileSession = useProfileSession;
