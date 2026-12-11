import { expect, test } from 'bun:test';
import { app } from '../src/index';

const ALLOWED = 'http://localhost:5173';

test('CORS preflight web + response allowed origin', async () => {
  const preflight = await app.handle(
    new Request('http://localhost/admin/users', {
      method: 'OPTIONS',
      headers: {
        origin: ALLOWED,
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'content-type,authorization',
      },
    }),
  );
  expect(preflight.status).toBe(204);
  expect(preflight.headers.get('access-control-allow-origin')).toBe(ALLOWED);
  expect(preflight.headers.get('access-control-allow-headers')?.toLowerCase()).toContain('content-type');
  expect(preflight.headers.get('access-control-allow-headers')?.toLowerCase()).toContain('authorization');

  const actual = await app.handle(new Request('http://localhost/config', { headers: { origin: ALLOWED } }));
  expect(actual.headers.get('access-control-allow-origin')).toBe(ALLOWED);
});

test('CORS disallowed origin tidak mendapat allow-origin', async () => {
  const res = await app.handle(new Request('http://localhost/config', { headers: { origin: 'https://evil.example' } }));
  expect(res.headers.get('access-control-allow-origin')).toBeNull();
});
