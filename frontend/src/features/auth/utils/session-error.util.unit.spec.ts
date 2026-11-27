import { expect, test } from '@playwright/test';
import { ApiClientError } from '@/lib/api-client';
import { resolveSessionAuthErrorAction } from './session-error.util';

test('resolveSessionAuthErrorAction routes role changes and locked accounts to explicit login banners', () => {
  const roleChangedErr = new ApiClientError(401, {
    type: 'about:blank',
    title: 'Unauthorized',
    status: 401,
    detail: 'Phiên đăng nhập đã hết hiệu lực do phân quyền hoặc trạng thái tài khoản vừa thay đổi',
    code: 'ROLE_OR_STATUS_CHANGED',
    instance: '/api/v1/auth/me',
  });
  expect(resolveSessionAuthErrorAction(roleChangedErr)).toEqual({
    kind: 'unauthorized',
    loginRedirect: '/login?reason=role_changed',
  });

  const plain401Err = new ApiClientError(401, {
    type: 'about:blank',
    title: 'Unauthorized',
    status: 401,
    detail: 'Vui lòng đăng nhập để tiếp tục',
    instance: '/api/v1/auth/me',
  });
  expect(resolveSessionAuthErrorAction(plain401Err)).toEqual({
    kind: 'unauthorized',
    loginRedirect: '/login',
  });

  const accountLockedErr = new ApiClientError(403, {
    type: 'about:blank',
    title: 'Forbidden',
    status: 403,
    detail: 'Tài khoản đã bị khóa, vui lòng liên hệ trung tâm',
    code: 'ACCOUNT_INACTIVE',
    instance: '/api/v1/auth/me',
  });
  expect(resolveSessionAuthErrorAction(accountLockedErr)).toEqual({
    kind: 'unauthorized',
    loginRedirect: '/login?reason=account_locked',
  });

  const plain403Err = new ApiClientError(403, {
    type: 'about:blank',
    title: 'Forbidden',
    status: 403,
    detail: 'Bạn không có quyền truy cập',
    instance: '/api/v1/admin/students',
  });
  expect(resolveSessionAuthErrorAction(plain403Err)).toEqual({
    kind: 'forbidden',
  });

  expect(resolveSessionAuthErrorAction(new Error('Network error'))).toEqual({
    kind: 'other',
  });
});
