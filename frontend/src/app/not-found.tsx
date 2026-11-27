import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Không tìm thấy trang',
  description: 'Đường dẫn bạn truy cập không tồn tại hoặc đã được thay đổi.',
};

export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--paper)] px-4 py-12">
      <section className="w-full max-w-md rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-8 text-center shadow-xs">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-lg border-2 border-[var(--red)] bg-[var(--red-soft)] font-han text-xl font-bold text-[var(--red)]">
          汉
        </div>
        <p className="num text-xs font-semibold tracking-widest text-[var(--red)] uppercase">
          Lỗi 404
        </p>
        <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-[var(--ink)]">
          Không tìm thấy trang
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[var(--ink-2)]">
          Đường dẫn bạn yêu cầu không tồn tại hoặc đã được di chuyển. Vui lòng quay lại cổng đăng nhập hệ thống.
        </p>
        <div className="mt-6 flex items-center justify-center gap-3">
          <Link
            href="/login"
            className="inline-flex min-h-12 items-center justify-center rounded-lg bg-[var(--red)] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[var(--red-ink)]"
          >
            Về trang đăng nhập
          </Link>
        </div>
      </section>
    </main>
  );
}
