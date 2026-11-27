import Link from 'next/link';

const sections = [
  { id: 'classes', href: '/admin/classes', label: 'Lớp học' },
  { id: 'courses', href: '/admin/courses', label: 'Khóa học HSK' },
] as const;

export function ClassManagementNav({ current }: { current: (typeof sections)[number]['id'] }) {
  return (
    <nav aria-label="Quản lý lớp học" className="flex flex-wrap gap-1 border-b border-[var(--line)]">
      {sections.map(({ id, href, label }) => (
        <Link key={id} href={href} aria-current={id === current ? 'page' : undefined}
          className={id === current
            ? 'border-b-2 border-[var(--red)] px-3 py-2 text-sm font-semibold text-[var(--red-ink)]'
            : 'px-3 py-2 text-sm font-medium text-[var(--ink-2)] hover:bg-[var(--hover)]'}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
