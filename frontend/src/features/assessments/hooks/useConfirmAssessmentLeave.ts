'use client';

import { useEffect } from 'react';

export function useConfirmAssessmentLeave(hasUnsavedChanges: boolean) {
  useEffect(() => {
    if (!hasUnsavedChanges) return;

    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    const confirmLink = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
      if (!link || (link.target && link.target !== '_self') || link.hasAttribute('download')) return;
      const target = new URL(link.href);
      if (target.origin !== location.origin ||
          (target.pathname === location.pathname && target.search === location.search)) return;
      if (!window.confirm('Bạn có thay đổi chưa lưu. Bạn có muốn rời trang?')) {
        event.preventDefault();
        event.stopPropagation();
      }
    };

    // shortcut: covers link clicks and page reloads, extend the guard if adding programmatic exits from the editor.
    document.addEventListener('click', confirmLink, true);
    window.addEventListener('beforeunload', beforeUnload);
    return () => {
      document.removeEventListener('click', confirmLink, true);
      window.removeEventListener('beforeunload', beforeUnload);
    };
  }, [hasUnsavedChanges]);
}
