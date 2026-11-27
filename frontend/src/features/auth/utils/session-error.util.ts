import {
  ApiClientError,
  isForbiddenError,
  isUnauthorizedError,
} from '@/lib/api-client';

export type SessionAuthErrorAction =
  | { kind: 'unauthorized'; loginRedirect: string }
  | { kind: 'forbidden' }
  | { kind: 'other' };

export function resolveSessionAuthErrorAction(error: unknown): SessionAuthErrorAction {
  const code = error instanceof ApiClientError ? error.problem?.code : undefined;

  if (isUnauthorizedError(error)) {
    return {
      kind: 'unauthorized',
      loginRedirect:
        code === 'ROLE_OR_STATUS_CHANGED' ? '/login?reason=role_changed' : '/login',
    };
  }

  if (isForbiddenError(error)) {
    if (code === 'ACCOUNT_INACTIVE') {
      return {
        kind: 'unauthorized',
        loginRedirect: '/login?reason=account_locked',
      };
    }
    return { kind: 'forbidden' };
  }

  return { kind: 'other' };
}
