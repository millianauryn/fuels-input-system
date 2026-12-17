// Uji apiFetch: 401 hanya logout bila sesi benar-benar tidak sah
// (UNAUTHORIZED), bukan 401 bisnis seperti WRONG_PASSWORD dari /me/password.
import { afterEach, beforeEach, expect, it, mock } from 'bun:test';

const logout = mock(async () => {});

mock.module('../store/auth', () => ({
  useAuthStore: { getState: () => ({ token: 'tok', logout }) },
}));
mock.module('../store/serverConfig', () => ({ getApiBaseUrl: () => 'http://server.test' }));

const { ApiError, apiFetch } = await import('./client');

const originalFetch = globalThis.fetch;
const respond = (status: number, body: unknown) => {
  globalThis.fetch = mock(async () =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    }),
  ) as unknown as typeof fetch;
};

beforeEach(() => logout.mockClear());
afterEach(() => {
  globalThis.fetch = originalFetch;
});

it('does not log out on WRONG_PASSWORD from /me/password', async () => {
  respond(401, { code: 'WRONG_PASSWORD' });
  await expect(apiFetch('/me/password', { method: 'POST', body: {} })).rejects.toMatchObject({
    code: 'WRONG_PASSWORD',
  });
  expect(logout).not.toHaveBeenCalled();
});

it('logs out on UNAUTHORIZED (invalid session)', async () => {
  respond(401, { code: 'UNAUTHORIZED' });
  await expect(apiFetch('/me')).rejects.toBeInstanceOf(ApiError);
  expect(logout).toHaveBeenCalledTimes(1);
});

it('does not log out on server errors and keeps the code', async () => {
  respond(500, { code: 'DB_ERROR' });
  await expect(apiFetch('/refuels')).rejects.toMatchObject({ code: 'DB_ERROR', status: 500 });
  expect(logout).not.toHaveBeenCalled();
});
