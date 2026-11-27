'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useRef, type RefObject } from 'react';

interface PortalRouteTransitionProps {
  mainRef: RefObject<HTMLElement | null>;
  scrollRef: RefObject<HTMLDivElement | null>;
}

const ENTER_DURATION_MS = 110;
const BAR_TRICKLE_MS = 1_200;
const BAR_COMPLETE_MS = 160;
const STUCK_SAFETY_MS = 8_000;

/** Subtle route entrance animation, scroll-to-top reset, and 2px top progress bar on portal navigation. */
export function PortalRouteTransition({ mainRef, scrollRef }: PortalRouteTransitionProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const routeKey = `${pathname ?? ''}?${searchParams?.toString() ?? ''}`;

  const barRef = useRef<HTMLDivElement | null>(null);
  const barActiveRef = useRef(false);
  const barAnimRef = useRef<Animation | null>(null);
  const mainAnimRef = useRef<Animation | null>(null);
  const safetyTimerRef = useRef<number | null>(null);
  const prevPathnameRef = useRef<string | null>(null);

  // Start the 2px top progress bar immediately when clicking an internal portal link.
  useEffect(() => {
    const clearSafety = () => {
      if (safetyTimerRef.current !== null) {
        window.clearTimeout(safetyTimerRef.current);
        safetyTimerRef.current = null;
      }
    };

    const handleClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      const target = event.target as HTMLElement | null;
      const anchor = target?.closest('a[href]') as HTMLAnchorElement | null;
      if (!anchor || anchor.target === '_blank' || anchor.hasAttribute('download')) return;

      let nextUrl: URL;
      try {
        nextUrl = new URL(anchor.href, window.location.href);
      } catch {
        return;
      }
      if (nextUrl.origin !== window.location.origin) return;
      if (nextUrl.pathname === window.location.pathname && nextUrl.search === window.location.search) return;

      const barEl = barRef.current;
      if (!barEl || typeof barEl.animate !== 'function') return;

      clearSafety();
      barActiveRef.current = true;
      barAnimRef.current?.cancel();
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      barAnimRef.current = barEl.animate(
        [
          { transform: 'scaleX(0.08)', opacity: 1 },
          { transform: 'scaleX(0.82)', opacity: 1 },
        ],
        {
          duration: reducedMotion ? 1 : BAR_TRICKLE_MS,
          easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
          fill: 'forwards',
        },
      );

      safetyTimerRef.current = window.setTimeout(() => {
        barActiveRef.current = false;
        barAnimRef.current?.cancel();
        barAnimRef.current = null;
      }, STUCK_SAFETY_MS);
    };

    document.addEventListener('click', handleClick, true);
    return () => {
      document.removeEventListener('click', handleClick, true);
      clearSafety();
      barAnimRef.current?.cancel();
      mainAnimRef.current?.cancel();
    };
  }, []);

  // Complete progress bar + play lightweight entrance transition when route updates.
  useEffect(() => {
    const currentPath = pathname ?? '';
    const isInitialMount = prevPathnameRef.current === null;
    const pathChanged = !isInitialMount && prevPathnameRef.current !== currentPath;
    prevPathnameRef.current = currentPath;

    if (safetyTimerRef.current !== null) {
      window.clearTimeout(safetyTimerRef.current);
      safetyTimerRef.current = null;
    }

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (barActiveRef.current) {
      barActiveRef.current = false;
      const barEl = barRef.current;
      if (barEl && typeof barEl.animate === 'function') {
        const currentTransform = window.getComputedStyle(barEl).transform;
        const fromTransform = currentTransform && currentTransform !== 'none' ? currentTransform : 'scaleX(0.82)';
        barAnimRef.current?.cancel();
        barAnimRef.current = barEl.animate(
          [
            { transform: fromTransform, opacity: 1 },
            { transform: 'scaleX(1)', opacity: 1, offset: 0.55 },
            { transform: 'scaleX(1)', opacity: 0 },
          ],
          { duration: reducedMotion ? 1 : BAR_COMPLETE_MS, easing: 'ease-out' },
        );
      }
    }

    if (!pathChanged) return;

    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }

    const mainEl = mainRef.current;
    if (!reducedMotion && mainEl && typeof mainEl.animate === 'function') {
      mainAnimRef.current?.cancel();
      mainAnimRef.current = mainEl.animate(
        [
          { opacity: 0.01, transform: 'translateY(3px)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: ENTER_DURATION_MS, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      );
    }
  }, [pathname, routeKey, mainRef, scrollRef]);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-x-0 top-0 z-[70] h-[2px] overflow-hidden"
    >
      <div
        ref={barRef}
        className="h-full w-full origin-left scale-x-0 bg-[var(--red)] opacity-0 will-change-transform"
      />
    </div>
  );
}
