// POST /auth/login — {username, password} → {token, user}. Password tidak pernah
// dikembalikan; hash compared dengan bcryptjs.
import { Elysia, t } from 'elysia';
import { compare } from 'bcryptjs';
import { sql } from 'drizzle-orm';
import { db } from '../db';
import { users } from '../db/schema';
import { jwtPlugin } from '../plugins/auth';
import { logError } from '../log';
import { getObserverScope } from '../scope';
import { hitRateLimit } from '../rateLimit';

// Batas percobaan login per (IP + username): 10 per 15 menit — anti brute force.
const LOGIN_LIMIT = 10;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;

export const authRoutes = new Elysia({ prefix: '/auth' })
  .use(jwtPlugin)
  // Body yang tidak bisa diparse / kurang field tidak bisa diautentikasi.
  .onError(({ code, set }) => {
    if (code === 'VALIDATION' || code === 'PARSE') {
      set.status = 401;
      return { code: 'WRONG_CREDENTIALS' };
    }
  })
  .post(
    '/login',
    async ({ body, jwt, status, request, server }) => {
      const username = body.username.trim();
      // Di belakang reverse proxy IP socket selalu IP proxy; bila TRUST_PROXY=1
      // (port server bind loopback di compose) pakai IP klien dari X-Forwarded-For.
      const forwarded =
        process.env.TRUST_PROXY === '1' ? request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() : undefined;
      const ip = forwarded || server?.requestIP(request)?.address || 'unknown';
      const key = username.toLowerCase();
      if (!hitRateLimit(`login:${ip}:${key}`, LOGIN_LIMIT, LOGIN_WINDOW_MS)) {
        return status(429, { code: 'RATE_LIMITED' });
      }
      try {
        const [row] = await db
          .select()
          .from(users)
          .where(sql`lower(${users.username}) = lower(${username})`);
        // User nonaktif ditolak dengan kode yang sama dengan password salah.
        if (!row || !row.active || !(await compare(body.password, row.passwordHash))) {
          return status(401, { code: 'WRONG_CREDENTIALS' });
        }
        const scope =
          row.role === 'observer'
            ? await getObserverScope(row.id)
            : { allBranches: false, branches: [] };
        return {
          token: await jwt.sign({ id: row.id, role: row.role, tokenVersion: row.tokenVersion }),
          user: {
            id: row.id,
            name: row.name,
            username: row.username,
            role: row.role,
            ...scope,
          },
        };
      } catch (err) {
        logError('auth', err);
        return status(500, { code: 'DB_ERROR' });
      }
    },
    { body: t.Object({ username: t.String(), password: t.String() }) },
  );

