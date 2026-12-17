// apiFetch: fetch wrapper dengan bearer token, timeout 15 detik, dan
// ApiError {code, status} yang mengutamakan kode error dari server.
import { getApiBaseUrl } from '../store/serverConfig';
import { useAuthStore } from '../store/auth';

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

const TIMEOUT_MS = 15_000;

function isPassthroughBody(body: unknown): body is BodyInit {
  if (typeof body === 'string') return true;
  if (typeof FormData !== 'undefined' && body instanceof FormData) return true;
  if (typeof Blob !== 'undefined' && body instanceof Blob) return true;
  if (typeof ArrayBuffer !== 'undefined' && body instanceof ArrayBuffer) return true;
  return false;
}

export async function apiFetch<T>(path: string, init: ApiInit = {}): Promise<T> {
  const { body, headers: initHeaders, ...rest } = init;
  const headers = new Headers(initHeaders);

  let payload: BodyInit | undefined;
  if (body !== undefined && body !== null) {
    if (isPassthroughBody(body)) {
      payload = body;
    } else {
      headers.set('content-type', 'application/json');
      payload = JSON.stringify(body);
    }
  }

  const token = useAuthStore.getState().token;
  if (token) headers.set('authorization', `Bearer ${token}`);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const baseUrl = getApiBaseUrl();
  let response: Response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      ...rest,
      body: payload,
      headers,
      signal: controller.signal,
    });
  } catch (err) {
    // Offline/timeout bukan bukti sesi tidak sah: jangan logout.
    console.warn('[api] fetch gagal', baseUrl, path, err);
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
    const code = (parsed as { code?: unknown } | null)?.code;
    // Hanya 401 UNAUTHORIZED yang berarti sesi tidak sah. 401 bisnis lain
    // (mis. WRONG_PASSWORD saat ganti sandi) tidak boleh menghapus sesi.
    if (response.status === 401 && code === 'UNAUTHORIZED' && path !== '/auth/login') {
      void useAuthStore.getState().logout();
    }
    throw new ApiError(typeof code === 'string' ? code : 'UNKNOWN', response.status);
  }

  return parsed as T;
}
