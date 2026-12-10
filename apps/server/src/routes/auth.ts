// POST /auth/login — {phone, password} → {token, user}. Password tidak pernah
// dikembalikan; hash compared dengan bcryptjs.
import { Elysia, t } from 'elysia';
import { compare } from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { db } from '../db';
import { users } from '../db/schema';
import { jwtPlugin } from '../plugins/auth';
import { logError } from '../log';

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
    async ({ body, jwt, status }) => {
      try {
        const [row] = await db.select().from(users).where(eq(users.phone, body.phone));
        // User nonaktif ditolak dengan kode yang sama dengan password salah.
        if (!row || !row.active || !(await compare(body.password, row.passwordHash))) {
          return status(401, { code: 'WRONG_CREDENTIALS' });
        }
        return {
          token: await jwt.sign({ id: row.id, role: row.role }),
          user: { id: row.id, name: row.name, phone: row.phone, role: row.role },
        };
      } catch (err) {
        logError('auth', err);
        return status(500, { code: 'DB_ERROR' });
      }
    },
    { body: t.Object({ phone: t.String(), password: t.String() }) },
  );
