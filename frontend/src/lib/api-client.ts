/**
 * RFC 7807 / RFC 9457 Problem Details for HTTP APIs
 */
export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail: string;
  code?: string;
  instance: string;
  timestamp?: string;
  invalidParams?: string[];
  [key: string]: unknown;
}

export const API_BASE_URL = '/api/v1';

const LEGACY_ACCESS_TOKEN_STORAGE_KEY = 'webedu_access_token';
const EXAM_DRAFT_STORAGE_PREFIX = 'webedu_exam_draft_';

function purgeStorageKeys(storage: Storage, includeExamDrafts: boolean): void {
  storage.removeItem(LEGACY_ACCESS_TOKEN_STORAGE_KEY);
  if (!includeExamDrafts) {
    return;
  }
  for (let i = storage.length - 1; i >= 0; i -= 1) {
    const key = storage.key(i);
    if (key && key.startsWith(EXAM_DRAFT_STORAGE_PREFIX)) {
      storage.removeItem(key);
    }
  }
}

function purgeLegacyAccessTokensOnly(): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    purgeStorageKeys(window.localStorage, false);
    purgeStorageKeys(window.sessionStorage, false);
  } catch {
    // Bỏ qua nếu trình duyệt hạn chế quyền truy cập Storage
  }
}

/**
 * Xóa triệt để mọi khóa token cũ và bản nháp bài thi cục bộ khi đăng nhập/đăng xuất/hết phiên.
 * Phiên xác thực trình duyệt sử dụng duy nhất Cookie HttpOnly (SameSite=Lax),
 * không bao giờ lưu trữ JWT trong localStorage, sessionStorage hay biến JS.
 */
export function purgeLegacyWebStorageTokens(): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    purgeStorageKeys(window.localStorage, true);
    purgeStorageKeys(window.sessionStorage, true);
  } catch {
    // Bỏ qua nếu trình duyệt hạn chế quyền truy cập Storage
  }
}

function normalizeHeaders(headersInit?: HeadersInit): Record<string, string> {
  if (!headersInit) {
    return {};
  }
  if (headersInit instanceof Headers) {
    const normalized: Record<string, string> = {};
    headersInit.forEach((value, key) => {
      normalized[key] = value;
    });
    return normalized;
  }
  if (Array.isArray(headersInit)) {
    const normalized: Record<string, string> = {};
    for (const [key, value] of headersInit) {
      normalized[key] = value;
    }
    return normalized;
  }
  return { ...headersInit };
}

export class ApiClientError extends Error {
  constructor(
    public readonly status: number,
    public readonly problem: ProblemDetails,
  ) {
    const errorDetails = problem.invalidParams?.length
      ? `${problem.detail}: ${problem.invalidParams.join(', ')}`
      : problem.detail || problem.title || `API Request Failed with status ${status}`;
    super(errorDetails);
    this.name = 'ApiClientError';
  }


}

export async function fetchApi<T>(
  endpoint: string,
  options: RequestInit = {},
): Promise<T> {
  purgeLegacyAccessTokensOnly();
  const url = `${API_BASE_URL}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;

  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const defaultHeaders: Record<string, string> = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    'X-Requested-With': 'XMLHttpRequest',
  };

  const response = await fetch(url, {
    ...options,
    credentials: 'include',
    headers: {
      ...defaultHeaders,
      ...normalizeHeaders(options.headers),
    },
  });

  const method = (options.method ?? 'GET').toUpperCase();
  if (response.status === 401 || (response.ok && method !== 'GET')) {
    clearPortalReadCache();
  }

  if (!response.ok) {
    let problem: ProblemDetails;
    try {
      problem = (await response.json()) as ProblemDetails;
    } catch {
      problem = {
        type: 'about:blank',
        title: response.statusText || 'HTTP Error',
        status: response.status,
        detail: 'Lỗi phản hồi không xác định từ máy chủ',
        instance: endpoint,
        timestamp: new Date().toISOString(),
      };
    }
    throw new ApiClientError(response.status, problem);
  }

  if (response.status === 204) {
    return undefined as unknown as T;
  }

  const rawText = await response.text();
  if (!rawText || !rawText.trim()) {
    return undefined as unknown as T;
  }

  try {
    return JSON.parse(rawText) as T;
  } catch {
    return rawText as unknown as T;
  }
}

export const requestJson = fetchApi;

/**
 * Tùy chọn chung cho các lời gọi API đọc dữ liệu: cho phép hủy request
 * (AbortController) để tránh phản hồi cũ ghi đè phản hồi mới.
 */
export interface RequestOptions {
  signal?: AbortSignal;
}

/** Rejects with AbortError if caller aborts while still allowing shared underlying requests to finish. */
export function awaitWithAbort<T>(
  promise: Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  if (!signal) {
    return promise;
  }
  if (signal.aborted) {
    return Promise.reject(new DOMException('The operation was aborted.', 'AbortError'));
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      reject(new DOMException('The operation was aborted.', 'AbortError'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (error) => {
        signal.removeEventListener('abort', onAbort);
        reject(error);
      },
    );
  });
}

/** Deduplicates concurrent identical GET calls and caches resolved data for a short TTL. */
export function createRequestDeduper<T>(ttlMs: number) {
  const inFlight = new Map<string, Promise<T>>();
  const recent = new Map<string, { data: T; fetchedAt: number }>();

  return {
    run(key: string, fetcher: () => Promise<T>, signal?: AbortSignal): Promise<T> {
      const cached = recent.get(key);
      if (cached && Date.now() - cached.fetchedAt < ttlMs) {
        return awaitWithAbort(Promise.resolve(cached.data), signal);
      }
      let promise = inFlight.get(key);
      if (!promise) {
        const req = fetcher()
          .then((res) => {
            recent.set(key, { data: res, fetchedAt: Date.now() });
            return res;
          })
          .finally(() => {
            if (inFlight.get(key) === req) {
              inFlight.delete(key);
            }
          });
        inFlight.set(key, req);
        promise = req;
      }
      return awaitWithAbort(promise, signal);
    },
    clear() {
      inFlight.clear();
      recent.clear();
    },
  };
}

export const PORTAL_SWR_TTL_MS = 30_000;
export const PORTAL_FRESH_DEDUPE_MS = 2_500;
const MAX_PORTAL_CACHE = 40;

interface PortalCacheEntry {
  data: unknown;
  updatedAt: number;
}

const portalReadCache = new Map<string, PortalCacheEntry>();
const portalInFlight = new Map<string, Promise<unknown>>();
let portalCacheEpoch = 0;

/** Xóa toàn bộ SWR read cache khi đăng xuất, đổi role, hoặc sau khi mutation thành công. */
export function clearPortalReadCache(): void {
  portalCacheEpoch += 1;
  portalReadCache.clear();
  portalInFlight.clear();
}

/** Đọc dữ liệu SWR còn hạn (tối đa 30s) để seed state đồng bộ khi mở lại route. */
export function peekPortalCache<T>(endpoint: string): T | undefined {
  if (typeof window === 'undefined') {
    return undefined;
  }
  const entry = portalReadCache.get(endpoint);
  if (!entry) {
    return undefined;
  }
  if (Date.now() - entry.updatedAt >= PORTAL_SWR_TTL_MS) {
    portalReadCache.delete(endpoint);
    return undefined;
  }
  portalReadCache.delete(endpoint);
  portalReadCache.set(endpoint, entry);
  return entry.data as T;
}

function setPortalCacheEntry(endpoint: string, data: unknown): void {
  if (portalReadCache.has(endpoint)) {
    portalReadCache.delete(endpoint);
  } else if (portalReadCache.size >= MAX_PORTAL_CACHE) {
    const oldestKey = portalReadCache.keys().next().value;
    if (oldestKey !== undefined) {
      portalReadCache.delete(oldestKey);
    }
  }
  portalReadCache.set(endpoint, { data, updatedAt: Date.now() });
}

export interface CachedRequestOptions extends RequestOptions {
  fresh?: boolean;
  cache?: RequestCache;
}

/** Gọi GET qua bounded SWR cache + gộp request trùng trong 2.5s (StrictMode / hover prefetch + mount). */
export async function fetchPortalCached<T>(
  endpoint: string,
  options: CachedRequestOptions = {},
): Promise<T> {
  const { fresh = false, ...requestOptions } = options;
  if (!fresh) {
    const cached = portalReadCache.get(endpoint);
    if (cached && Date.now() - cached.updatedAt < PORTAL_FRESH_DEDUPE_MS) {
      return cached.data as T;
    }
    const existing = portalInFlight.get(endpoint) as Promise<T> | undefined;
    if (existing) {
      return awaitWithAbort(existing, requestOptions.signal);
    }
  }

  const epochAtStart = portalCacheEpoch;
  const promise = requestJson<T>(endpoint, {
    ...requestOptions,
    signal: undefined,
  }).then(
    (data) => {
      if (epochAtStart === portalCacheEpoch) {
        setPortalCacheEntry(endpoint, data);
      }
      if (portalInFlight.get(endpoint) === promise) {
        portalInFlight.delete(endpoint);
      }
      return data;
    },
    (error) => {
      if (portalInFlight.get(endpoint) === promise) {
        portalInFlight.delete(endpoint);
      }
      throw error;
    },
  );

  portalInFlight.set(endpoint, promise);
  return awaitWithAbort(promise, requestOptions.signal);
}

/** Pre-warm endpoint GET khi hover/focus link Sidebar (bỏ qua nếu vừa lấy trong 30s gần đây). */
export function prefetchPortalEndpoint(endpoint: string): void {
  if (typeof window === 'undefined') {
    return;
  }
  const entry = portalReadCache.get(endpoint);
  if (entry && Date.now() - entry.updatedAt < PORTAL_SWR_TTL_MS) {
    return;
  }
  void fetchPortalCached(endpoint).catch(() => undefined);
}

/**
 * Ghép query string từ tham số; bỏ qua giá trị rỗng/falsy (undefined, '', 0).
 * Trả về chuỗi rỗng hoặc chuỗi bắt đầu bằng '?'.
 */
export function buildQueryString(
  params: Record<string, string | number | undefined>,
): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value) {
      query.set(key, String(value));
    }
  }
  const qs = query.toString();
  return qs ? `?${qs}` : '';
}

const TECHNICAL_ERROR_MAP: Readonly<Record<string, string>> = {
  Unauthorized: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
  'Forbidden resource': 'Bạn không có quyền thực hiện thao tác này.',
  'Internal server error': 'Lỗi hệ thống máy chủ. Vui lòng thử lại sau.',
};

const NETWORK_ERROR_REGEX = /^(?:Failed to fetch|Load failed|NetworkError|HTTP \d{3})/i;

export function extractErrorMessage(
  error: unknown,
  fallback = 'Đã xảy ra lỗi không xác định. Vui lòng thử lại.',
): string {
  if (error instanceof ApiClientError) {
    if (error.problem.detail === 'Request validation failed') {
      const firstParam = error.problem.invalidParams?.[0]?.trim();
      // Chỉ hiển thị chi tiết validate nếu backend đã trả thông báo tiếng Việt có dấu
      if (firstParam && /[^\x00-\x7F]/.test(firstParam)) {
        return firstParam;
      }
      return fallback;
    }
    const detail = error.problem.detail?.trim();
    if (detail) {
      return TECHNICAL_ERROR_MAP[detail] ?? detail;
    }
    return fallback;
  }
  if (error instanceof Error && error.message) {
    const msg = error.message.trim();
    if (NETWORK_ERROR_REGEX.test(msg)) {
      return 'Không thể kết nối tới máy chủ. Vui lòng kiểm tra mạng và thử lại.';
    }
    return msg;
  }
  return fallback;
}

export function isUnauthorizedError(error: unknown): boolean {
  return error instanceof ApiClientError && error.status === 401;
}

export function isForbiddenError(error: unknown): boolean {
  return error instanceof ApiClientError && error.status === 403;
}
