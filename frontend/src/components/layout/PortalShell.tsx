'use client';

import { useRouter } from 'next/navigation';
import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { type PortalGuardStatus } from '@/features/auth/components/AccessDeniedState';
import {
  getCurrentUser,
  logoutUser,
  preloadCurrentUser,
  setActiveLogoutRedirect,
  type AuthUserDto,
} from '@/features/auth/api/auth.api';
import { PortalSessionContext, usePortalIdentity, type PortalSessionState } from '@/features/auth/hooks/usePortalSession';
import { IdleTimeoutWarningModal } from '@/features/auth/components/IdleTimeoutWarningModal';
import { useIdleTimeout } from '@/features/auth/hooks/useIdleTimeout';
import { usePendingEnrollmentCount } from '@/features/students/hooks/usePendingEnrollmentCount';
import { useOpenSupportCount } from '@/features/support/hooks/useOpenSupportCount';
import { PortalSidebar } from './PortalSidebar';
import { PortalTopbar } from './PortalTopbar';
import { MobileNavDrawer } from './MobileNavDrawer';
import { PortalRouteTransition } from './PortalRouteTransition';

preloadCurrentUser();

export function PortalShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const session = usePortalIdentity();
  const { user } = session;
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutFailed, setLogoutFailed] = useState(false);
  const [preferredRoleView, setPreferredRoleView] = useState<'ADMIN' | 'TEACHER'>('ADMIN');
  const loggingOutRef = useRef(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const mainRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const desktop = window.matchMedia('(min-width: 64rem)');
    const closeOnDesktop = () => {
      if (desktop.matches) setMobileMenuOpen(false);
    };
    desktop.addEventListener('change', closeOnDesktop);
    closeOnDesktop();
    return () => desktop.removeEventListener('change', closeOnDesktop);
  }, [mobileMenuOpen]);

  const executeLogout = useCallback(
    async (redirectUrl: string) => {
      if (loggingOutRef.current) return;
      loggingOutRef.current = true;
      setLoggingOut(true);
      setLogoutFailed(false);
      setActiveLogoutRedirect(redirectUrl);
      try {
        await logoutUser();
        router.replace(redirectUrl);
      } catch {
        loggingOutRef.current = false;
        setLoggingOut(false);
        setLogoutFailed(true);
        setActiveLogoutRedirect(null);
      }
    },
    [router],
  );

  useEffect(() => {
    loggingOutRef.current = false;
    setActiveLogoutRedirect(null);
    const timer = window.setTimeout(() => {
      setLoggingOut(false);
      setLogoutFailed(false);
      setMobileMenuOpen(false);
    }, 0);
    return () => {
      window.clearTimeout(timer);
      loggingOutRef.current = false;
      setLoggingOut(false);
      setLogoutFailed(false);
    };
  }, [user?.id]);

  const handleIdleExpire = useCallback(() => {
    void executeLogout('/login?reason=idle_timeout');
  }, [executeLogout]);

  const handleManualLogout = useCallback(() => {
    void executeLogout('/login');
  }, [executeLogout]);

  const { handleApiAuthError } = session;
  const keepAlive = useCallback(async () => {
    try {
      await getCurrentUser({ fresh: true, signal: AbortSignal.timeout(10_000) });
    } catch (error) {
      handleApiAuthError(error);
      throw error;
    }
  }, [handleApiAuthError]);
  const { checkingIdle, remainingSeconds, markActive, continuing, continueFailed } = useIdleTimeout(
    session.status === 'authorized' && !user?.rememberMe ? user?.id : undefined,
    handleIdleExpire,
    keepAlive,
  );
  const logoutError = logoutFailed ? 'Không thể đăng xuất. Vui lòng thử lại.' : '';

  const canRenderChildren =
    session.status !== 'checking' && !checkingIdle && remainingSeconds !== 0 && !loggingOut;

  const childStatus: PortalGuardStatus =
    remainingSeconds === 0 || loggingOut
      ? 'unauthorized'
      : session.status === 'checking' || checkingIdle
        ? 'checking'
        : session.status;

  // Keep child route segments mounted during auth/idle checks so Next.js instant validation never sees a dropped segment.
  const contextSession: PortalSessionState<AuthUserDto> =
    childStatus === session.status
      ? session
      : {
          ...session,
          status: childStatus,
          user: childStatus === 'unauthorized' ? null : session.user,
        };

  const hasAdminRole = Boolean(user?.roles?.includes('ADMIN'));
  const hasSuperadminRole = Boolean(user?.roles?.includes('SUPERADMIN'));
  const hasAdminTeacherSwitch = Boolean(
    hasAdminRole && user?.roles?.includes('TEACHER') && user?.effectiveRole !== 'SUPERADMIN',
  );
  const pendingCount = usePendingEnrollmentCount(hasAdminRole && canRenderChildren);
  const openSupportCount = useOpenSupportCount((hasAdminRole || hasSuperadminRole) && canRenderChildren);

  const handleSwitchRoleView = useCallback(
    (nextRole: 'ADMIN' | 'TEACHER') => {
      setPreferredRoleView(nextRole);
      setMobileMenuOpen(false);
      router.push(nextRole === 'ADMIN' ? '/admin/classes' : '/teacher/overview');
    },
    [router],
  );

  return (
    <div className="fixed inset-0 flex w-full overflow-hidden bg-[var(--paper)]">
      <div className={checkingIdle || remainingSeconds === 0 ? 'hidden' : 'contents'} inert={remainingSeconds !== null}>
        <Suspense fallback={null}>
          <PortalSidebar
            user={user}
            pendingCount={pendingCount}
            openSupportCount={openSupportCount}
            preferredRoleView={preferredRoleView}
            onSwitchRoleView={hasAdminTeacherSwitch ? handleSwitchRoleView : undefined}
            onLogout={handleManualLogout}
            loggingOut={loggingOut}
          />
          <MobileNavDrawer
            open={mobileMenuOpen && remainingSeconds === null}
            onClose={() => setMobileMenuOpen(false)}
            user={user}
            pendingCount={pendingCount}
            openSupportCount={openSupportCount}
            preferredRoleView={preferredRoleView}
            onSwitchRoleView={hasAdminTeacherSwitch ? handleSwitchRoleView : undefined}
            onLogout={handleManualLogout}
            loggingOut={loggingOut}
          />
        </Suspense>
        <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
          <Suspense fallback={null}>
            <PortalRouteTransition mainRef={mainRef} scrollRef={scrollRef} />
            <PortalTopbar
              user={user}
              preferredRoleView={preferredRoleView}
              notificationsActive={canRenderChildren && remainingSeconds === null}
              onOpenMobileMenu={() => setMobileMenuOpen(true)}
            />
          </Suspense>
          <div
            ref={scrollRef}
            tabIndex={0}
            className="portal-scroll flex-1 overflow-y-auto overscroll-none [scrollbar-gutter:stable] focus:outline-none"
          >
            <main ref={mainRef} className="p-4 sm:p-6 lg:p-7 max-w-[1240px] w-full mx-auto">
              <PortalSessionContext.Provider value={contextSession}>
                {children}
              </PortalSessionContext.Provider>
            </main>
          </div>
        </div>
      </div>

      {logoutError && remainingSeconds === null ? (
        <p role="alert" className="fixed left-4 right-4 top-4 z-[60] rounded-lg border border-[var(--red)] bg-[var(--red-soft)] p-3 text-sm font-semibold text-[var(--red-ink)] sm:left-auto">
          {logoutError}
        </p>
      ) : null}

      <IdleTimeoutWarningModal
        key={remainingSeconds === 0 ? 'expired' : 'warning'}
        remainingSeconds={remainingSeconds}
        onContinue={markActive}
        onLogoutNow={remainingSeconds === 0 ? handleIdleExpire : handleManualLogout}
        loggingOut={loggingOut}
        continuing={continuing}
        actionError={logoutError || (remainingSeconds !== 0 && continueFailed
          ? 'Không thể tiếp tục phiên làm việc. Vui lòng thử lại.'
          : '')}
      />
    </div>
  );
}
