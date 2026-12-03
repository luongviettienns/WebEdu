import type { AuthUserDto } from '@/features/auth/api/auth.api';
import { resolveClassListPermissions } from '@/features/classes/permissions/class-permissions';
import { getMonthGridBounds } from '@/features/schedules/hooks/useCalendarSchedule';
import { buildQueryString, prefetchPortalEndpoint } from '@/lib/api-client';
import { getTodayVnIsoDate } from '@/lib/utils/date';

function getDefaultCalendarEndpoint(): string {
  const grid = getMonthGridBounds(getTodayVnIsoDate().slice(0, 7));
  return `/schedules/calendar?from=${grid.from}&to=${grid.to}`;
}

/** Ánh xạ đường dẫn Sidebar sang các GET API mặc định để pre-warm trước khi click. */
export function resolvePrefetchEndpoints(
  href: string,
  user?: Pick<AuthUserDto, 'id' | 'roles'> | null,
): string[] {
  const isAdmin = Boolean(user && resolveClassListPermissions(user.roles).canViewAllClasses);

  switch (href) {
    case '/superadmin/settings':
      return [
        '/system-settings/users?page=1&limit=20',
        '/system-settings/audit-logs?page=1&limit=20',
        '/system-settings/ai-grading',
      ];
    case '/teacher/overview':
      return ['/progress/teacher-overview'];
    case '/teacher/classes': {
      const teacherId = isAdmin && user ? user.id : undefined;
      return [
        `/classes${buildQueryString({ teacherId, page: 1, limit: 20 })}`,
        `/classes${buildQueryString({ teacherId, page: 1, limit: 1 })}`,
      ];
    }
    case '/teacher/schedules':
      return [
        getDefaultCalendarEndpoint(),
        '/classes?includeEnded=true&limit=100',
        ...(isAdmin ? ['/teachers?limit=100'] : []),
      ];
    case '/teacher/assessments':
      return ['/assessments?page=1&limit=20'];
    case '/admin/overview':
      return ['/progress/admin-overview'];
    case '/admin/students':
      return ['/students?page=1&limit=20', '/classes?limit=100'];
    case '/admin/students/pending':
      return ['/students/pending-enrollment', '/students/available-classes'];
    case '/admin/classes':
      return ['/classes?page=1&limit=20'];
    case '/admin/schedules':
      return [
        getDefaultCalendarEndpoint(),
        '/classes?includeEnded=true&limit=100',
        '/teachers?limit=100',
      ];
    case '/admin/schedule-logs':
      return [
        '/classes?includeEnded=true&limit=100',
        '/schedules/change-logs?page=1&limit=20',
      ];
    case '/admin/teachers':
      return ['/teachers?page=1&limit=20'];
    case '/admin/support':
      return ['/support/tickets?scope=inbox&page=1&limit=15'];
    case '/support':
      return ['/support/tickets?scope=mine&page=1&limit=15'];
    case '/student/overview':
      return [
        '/attendance/me',
        '/assignments/me',
        '/progress/me',
        ...(user?.roles.includes('STUDENT')
          ? [`/students/${encodeURIComponent(user.id)}`]
          : []),
      ];
    case '/student/schedule':
      return ['/attendance/me'];
    case '/student/assignments':
      return ['/assignments/me'];
    case '/student/results':
      return ['/progress/me'];
    default:
      return [];
  }
}

/** Pre-warm bundle Next.js + API GET mặc định khi hover/focus item Sidebar. */
export function prefetchSidebarRoute(
  href: string,
  prefetchRoute: (url: string) => void,
  user?: Pick<AuthUserDto, 'id' | 'roles'> | null,
): void {
  prefetchRoute(href);
  for (const endpoint of resolvePrefetchEndpoints(href, user)) {
    prefetchPortalEndpoint(endpoint);
  }
}
