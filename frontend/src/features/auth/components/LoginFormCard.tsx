'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import React, { Suspense } from 'react';
import { PasswordInput } from '@/components/ui/PasswordInput';

interface LoginFormCardProps {
  email: string;
  setEmail: (val: string) => void;
  password: string;
  setPassword: (val: string) => void;
  rememberMe: boolean;
  setRememberMe: (val: boolean) => void;
  emailError: string;
  setEmailError: (val: string) => void;
  passwordError: string;
  setPasswordError: (val: string) => void;
  serverError: string;
  submitting: boolean;
  onSubmit: (e: React.FormEvent<HTMLFormElement>) => void;
}

function LoginStatusBanners() {
  const searchParams = useSearchParams();
  const registeredSuccess = searchParams.get('registered') === '1';
  const resetSuccess = searchParams.get('reset') === '1';
  const reason = searchParams.get('reason');
  const idleTimeout = reason === 'idle_timeout';
  const roleChanged = reason === 'role_changed';
  const accountLocked = reason === 'account_locked';

  return (
    <>
      {registeredSuccess && (
        <div
          role="status"
          className="mb-6 rounded-xl border border-[var(--jade)]/30 bg-[var(--jade-soft)] p-3.5 text-sm font-medium text-[var(--jade)]"
        >
          Đăng ký thành công. Vui lòng chờ trung tâm xếp lớp. Bạn có thể đăng
          nhập ngay để theo dõi trạng thái hồ sơ.
        </div>
      )}

      {resetSuccess && (
        <div
          role="status"
          className="mb-6 rounded-xl border border-[var(--jade)]/30 bg-[var(--jade-soft)] p-3.5 text-sm font-medium text-[var(--jade)]"
        >
          Đặt lại mật khẩu thành công. Vui lòng đăng nhập bằng mật khẩu mới.
        </div>
      )}

      {idleTimeout && (
        <div
          role="alert"
          className="mb-6 rounded-xl border border-[var(--amber)]/30 bg-[var(--amber-soft)] p-3.5 text-sm font-medium text-[var(--amber)]"
        >
          Phiên đăng nhập đã tự động kết thúc sau 60 phút không có hoạt động.
          Vui lòng đăng nhập lại.
        </div>
      )}

      {roleChanged && (
        <div
          role="alert"
          className="mb-6 rounded-xl border border-[var(--amber)]/30 bg-[var(--amber-soft)] p-3.5 text-sm font-medium text-[var(--amber)]"
        >
          Phân quyền hoặc trạng thái tài khoản của bạn vừa được cập nhật. Vui
          lòng đăng nhập lại để áp dụng thay đổi.
        </div>
      )}

      {accountLocked && (
        <div
          role="alert"
          className="mb-6 rounded-xl border border-[var(--red)]/30 bg-[var(--red-soft)] p-3.5 text-sm font-medium text-[var(--red-ink)]"
        >
          Tài khoản của bạn đã bị vô hiệu hóa. Vui lòng liên hệ trung tâm để
          được hỗ trợ.
        </div>
      )}
    </>
  );
}

export function LoginFormCard({
  email,
  setEmail,
  password,
  setPassword,
  rememberMe,
  setRememberMe,
  emailError,
  setEmailError,
  passwordError,
  setPasswordError,
  serverError,
  submitting,
  onSubmit,
}: LoginFormCardProps) {
  return (
    <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-6 py-6 shadow-xs sm:px-7 sm:py-6">
      <Suspense fallback={null}>
        <LoginStatusBanners />
      </Suspense>

      {serverError && (
        <div
          role="alert"
          className="mb-6 rounded-xl border border-[var(--red)]/30 bg-[var(--red-soft)] p-3.5 text-sm font-medium text-[var(--red-ink)]"
        >
          {serverError}
        </div>
      )}

      <form onSubmit={onSubmit} noValidate className="space-y-3.5">
        <div className="space-y-1.5">
          <label
            htmlFor="login-email"
            className="block text-sm font-medium text-[var(--ink)]"
          >
            Email đăng nhập <span className="text-[var(--red)]">*</span>
          </label>
          <input
            id="login-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (emailError) setEmailError('');
            }}
            placeholder="nhap-email@example.com"
            aria-invalid={Boolean(emailError)}
            className={`w-full rounded-lg border px-3.5 py-2 text-sm text-[var(--ink)] placeholder:text-[var(--ink-3)] transition-colors focus:outline-none focus:ring-2 ${
              emailError
                ? 'border-[var(--red)] bg-[var(--red-soft)]/40 focus:border-[var(--red)] focus:ring-[var(--red)]/20'
                : 'border-[var(--line-2)] bg-white focus:border-[var(--blue)] focus:ring-[var(--blue)]/20'
            }`}
          />
          {emailError && (
            <p role="alert" className="text-xs font-medium text-[var(--red-ink)]">
              {emailError}
            </p>
          )}
        </div>

        <PasswordInput
          id="login-password"
          name="password"
          label="Mật khẩu"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            if (passwordError) setPasswordError('');
          }}
          placeholder="••••••••"
          error={passwordError}
        />

        <div className="flex items-center justify-between gap-2">
          <label className="inline-flex items-center gap-2 text-sm text-[var(--ink-2)] cursor-pointer">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="h-4 w-4 rounded border-[var(--line-2)] text-[var(--red)] focus:ring-[var(--red)]"
            />
            <span>Ghi nhớ đăng nhập (7 ngày)</span>
          </label>

          <Link
            href="/forgot-password"
            className="text-sm font-semibold text-[var(--red)] hover:text-[var(--red-ink)] transition-colors"
          >
            Quên mật khẩu?
          </Link>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="flex min-h-12 w-full items-center justify-center rounded-lg bg-[var(--red)] px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-[var(--red-ink)] focus:outline-none focus:ring-2 focus:ring-[var(--red)]/30 disabled:opacity-60 transition-colors active:scale-[0.98]"
        >
          {submitting ? 'Đang xử lý...' : 'Đăng nhập'}
        </button>
      </form>

      <div className="mt-4 border-t border-[var(--line)] pt-3.5 text-center">
        <p className="text-sm text-[var(--ink-2)]">
          Chưa có tài khoản học viên?{' '}
          <Link
            href="/register"
            className="font-semibold text-[var(--red)] hover:text-[var(--red-ink)] transition-colors"
          >
            Đăng ký học viên mới
          </Link>
        </p>
      </div>
    </div>
  );
}
