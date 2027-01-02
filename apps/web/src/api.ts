// apiFetch: fetch wrapper dengan bearer token, timeout 15 detik, dan
// ApiError {code, status} yang mengutamakan kode error dari server.
// 401 di endpoint selain /auth/login berarti sesi tidak sah: hapus token
// lalu redirect ke /login (reload penuh agar state React ikut ter-reset).

export const TOKEN_KEY = 'catat-bbm-web-token';
export const USER_KEY = 'catat-bbm-web-user';

const TIMEOUT_MS = 15_000;

export class ApiError extends Error {
  code: string;
  status: number;

  constructor(code: string, status: number) {
    super(code);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
  }
}

export type ApiInit = Omit<RequestInit, 'body'> & { body?: unknown };

// Pemetaan murni body error → kode string; dipisah agar bisa dites unit.
export function parseErrorCode(body: unknown): string | null {
  if (typeof body === 'object' && body !== null) {
    const code = (body as { code?: unknown }).code;
    if (typeof code === 'string' && code.length > 0) return code;
  }
  return null;
}

// Pemetaan murni response gagal → ApiError; dipisah dari fetch agar bisa dites unit.
export function toApiError(status: number, body: unknown): ApiError {
  return new ApiError(parseErrorCode(body) ?? 'UNKNOWN', status);
}

export function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

export async function apiFetch<T>(path: string, init: ApiInit = {}): Promise<T> {
  const { body, headers: initHeaders, ...rest } = init;
  const headers = new Headers(initHeaders);

  if (body !== undefined && body !== null) {
    headers.set('content-type', 'application/json');
  }

  const token = localStorage.getItem(TOKEN_KEY);
  if (token) headers.set('authorization', `Bearer ${token}`);

  // Default kosong = satu-origin (web disajikan API). Origin terpisah (dev/Docker)
  // wajib mengisi VITE_API_URL eksplisit saat build.
  const base = (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '');

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(`${base}${path}`, {
      ...rest,
      body: body === undefined || body === null ? undefined : JSON.stringify(body),
      headers,
      signal: controller.signal,
    });
  } catch {
    // Offline/timeout bukan bukti sesi tidak sah: jangan logout.
    throw new ApiError('NETWORK_ERROR', 0);
  } finally {
    clearTimeout(timeout);
  }

  const text = await response.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    // 401 dari endpoint selain login: sesi kadaluarsa/invalid → keluarkan.
    if (response.status === 401 && path !== '/auth/login') {
      clearSession();
      window.location.replace('/login');
    }
    throw toApiError(response.status, parsed);
  }

  return parsed as T;
}
