import type { Role } from '@/types/user';

export interface NavItem {
  href: string;
  label: string;
  han: string;
  badge?: number;
}

export interface NavGroup {
  title: string;
  items: NavItem[];
}

const SUPERADMIN_SETTINGS_ITEM: NavItem = {
  href: '/superadmin/settings',
  label: 'Vận hành hệ thống',
  han: '系统',
};

const TEACHER_OVERVIEW_ITEM: NavItem = {
  href: '/teacher/overview',
  label: 'Tổng quan',
  han: '概览',
};

const TEACHER_CLASS_ITEM: NavItem = {
  href: '/teacher/classes',
  label: 'Lớp học phụ trách',
  han: '班级',
};

const TEACHER_SCHEDULE_ITEM: NavItem = {
  href: '/teacher/schedules',
  label: 'Lịch dạy',
  han: '课表',
};

const TEACHER_ASSESSMENT_ITEM: NavItem = {
  href: '/teacher/assessments',
  label: 'Ngân hàng đề',
  han: '题库',
};

interface AdminSectionOptions {
  pendingCount: number;
  openSupportCount: number;
  includeSuperadmin: boolean;
  includeAdminOnly: boolean;
  includeAssessments: boolean;
  includeTeacherPersonal: boolean;
}

/** Builds the shared admin/superadmin primary section without duplicating item definitions. */
function buildAdminSectionItems({
  pendingCount,
  openSupportCount,
  includeSuperadmin,
  includeAdminOnly,
  includeAssessments,
  includeTeacherPersonal,
}: AdminSectionOptions): NavItem[] {
  return [
    ...(includeSuperadmin ? [SUPERADMIN_SETTINGS_ITEM] : []),
    ...(includeAdminOnly
      ? [{ href: '/admin/overview', label: 'Tổng quan các lớp', han: '概览' }]
      : []),
    { href: '/admin/students', label: 'Học viên', han: '学员' },
    ...(includeAdminOnly
      ? [
          {
            href: '/admin/students/pending',
            label: 'Chờ xếp lớp',
            han: '待分班',
            badge: pendingCount,
          },
          { href: '/admin/classes', label: 'Quản lý lớp học', han: '班级' },
          { href: '/admin/schedules', label: 'Lịch học', han: '课表' },
        ]
      : []),
    { href: '/admin/schedule-logs', label: 'Nhật ký đổi lịch', han: '日志' },
    { href: '/admin/teachers', label: 'Giáo viên', han: '教师' },
    {
      href: '/admin/support',
      label: 'Hộp thư hỗ trợ',
      han: '支持',
      badge: openSupportCount,
    },
    ...(includeAssessments ? [TEACHER_ASSESSMENT_ITEM] : []),
    ...(includeTeacherPersonal ? [TEACHER_OVERVIEW_ITEM, TEACHER_CLASS_ITEM, TEACHER_SCHEDULE_ITEM] : []),
  ];
}

function createStudentStudyGroup(): NavGroup {
  return {
    title: 'HỌC TẬP',
    items: [
      { href: '/student/overview', label: 'Tình trạng học cá nhân', han: '概览' },
      { href: '/student/schedule', label: 'Lịch học & điểm danh', han: '课表' },
      { href: '/student/assignments', label: 'Bài tập & Đề thi', han: '作业' },
      { href: '/student/results', label: 'Kết quả học tập', han: '成绩' },
    ],
  };
}

function createAccountGroup(includeSupport: boolean): NavGroup {
  return {
    title: 'TÀI KHOẢN',
    items: [
      { href: '/profile', label: 'Hồ sơ cá nhân', han: '个人' },
      ...(includeSupport ? [{ href: '/support', label: 'Gửi thư hỗ trợ', han: '支持' }] : []),
    ],
  };
}

/** Appends the optional student study group and the universal account group. */
function appendStudentAndAccountGroups(
  primaryGroups: NavGroup[],
  includeStudentGroup: boolean,
  includeSupportLink: boolean,
): NavGroup[] {
  return [
    ...primaryGroups,
    ...(includeStudentGroup ? [createStudentStudyGroup()] : []),
    createAccountGroup(includeSupportLink),
  ];
}

export function getUserInitials(fullName?: string | null): string {
  if (!fullName || !fullName.trim()) return 'TD';
  return fullName
    .trim()
    .split(/\s+/)
    .slice(-2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
}

export function getGroupedNavLinks(
  role: Role | undefined,
  assignedRoles: readonly Role[] | undefined,
  pendingCount: number,
  openSupportCount = 0,
): NavGroup[] {
  const hasAdminRole = Boolean(assignedRoles?.includes('ADMIN'));
  const hasTeacherRole = Boolean(assignedRoles?.includes('TEACHER'));
  const hasStudentRole = Boolean(assignedRoles?.includes('STUDENT'));
  const canSendSupport = hasStudentRole || hasTeacherRole;

  switch (role) {
    case 'SUPERADMIN':
      return appendStudentAndAccountGroups(
        [
          {
            title: 'HỆ THỐNG',
            items: buildAdminSectionItems({
              pendingCount,
              openSupportCount,
              includeSuperadmin: true,
              includeAdminOnly: hasAdminRole,
              includeAssessments: hasAdminRole || hasTeacherRole,
              includeTeacherPersonal: hasTeacherRole,
            }),
          },
        ],
        hasStudentRole,
        canSendSupport,
      );

    case 'ADMIN':
      return appendStudentAndAccountGroups(
        [
          {
            title: 'VẬN HÀNH & DANH MỤC',
            items: buildAdminSectionItems({
              pendingCount,
              openSupportCount,
              includeSuperadmin: false,
              includeAdminOnly: true,
              includeAssessments: true,
              includeTeacherPersonal: false,
            }),
          },
        ],
        hasStudentRole,
        hasStudentRole,
      );

    case 'TEACHER':
      return appendStudentAndAccountGroups(
        [
          {
            title: 'GIẢNG DẠY',
            items: [TEACHER_OVERVIEW_ITEM, TEACHER_CLASS_ITEM, TEACHER_SCHEDULE_ITEM, TEACHER_ASSESSMENT_ITEM],
          },
        ],
        hasStudentRole,
        true,
      );

    case 'STUDENT':
    default:
      return appendStudentAndAccountGroups([], true, true);
  }
}

export function resolveActiveRoleView(
  pathname: string,
  effectiveRole: Role | undefined,
  roles: readonly Role[] | undefined,
  preferredRoleView: 'ADMIN' | 'TEACHER',
): Role | undefined {
  const hasAdminTeacherSwitch = Boolean(
    roles?.includes('ADMIN') && roles?.includes('TEACHER') && effectiveRole !== 'SUPERADMIN',
  );
  if (!hasAdminTeacherSwitch) {
    return effectiveRole;
  }
  if (
    pathname.startsWith('/teacher/overview') ||
    pathname.startsWith('/teacher/classes') ||
    pathname.startsWith('/teacher/schedules') ||
    pathname.startsWith('/teacher/assignments')
  ) {
    return 'TEACHER';
  }
  if (pathname.startsWith('/admin')) {
    return 'ADMIN';
  }
  return preferredRoleView;
}
