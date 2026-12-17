// Autentikasi bearer: token JWT 7 hari, payload {id, role}.
import { Elysia } from 'elysia';
import { jwt } from '@elysiajs/jwt';
import { eq } from 'drizzle-orm';
import { db } from '../db';
import { users } from '../db/schema';
import { logError } from '../log';

const secret = process.env.JWT_SECRET;
if (!secret) throw new Error('JWT_SECRET belum diisi (salin .env.example ke .env).');

export const jwtPlugin = new Elysia({ name: 'jwt' }).use(
  jwt({ name: 'jwt', secret, exp: '7d' }),
);

// Mengisi context.user = {id, role}; tanpa token / token tidak sah → 401.
// Token sah belum cukup: user harus masih ada dan `active` — user yang
// dinonaktifkan langsung kehilangan akses tanpa menunggu token kedaluwarsa.
export const authPlugin = new Elysia({ name: 'auth' })
  .use(jwtPlugin)
  .derive({ as: 'scoped' }, async ({ headers, jwt, status }) => {
    const header = headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    const payload = token ? await jwt.verify(token) : false;
    const role = payload ? payload.role : undefined;
    if (
      !payload ||
      typeof payload.id !== 'string' ||
      (role !== 'driver' && role !== 'superadmin' && role !== 'observer')
    ) {
      return status(401, { code: 'UNAUTHORIZED' });
    }
    try {
      // role diambil dari baris DB, bukan dari payload token: perubahan role
      // (promosi/demosi) langsung berlaku tanpa menunggu token kedaluwarsa.
      const [row] = await db
        .select({ id: users.id, role: users.role, active: users.active, tokenVersion: users.tokenVersion })
        .from(users)
        .where(eq(users.id, payload.id));
      if (!row || !row.active) return status(401, { code: 'UNAUTHORIZED' });
      // Token lama (tanpa versi dianggap 0) batal setelah ganti/reset password.
      if (Number(payload.tokenVersion ?? 0) !== row.tokenVersion) {
        return status(401, { code: 'UNAUTHORIZED' });
      }
      return { user: { id: row.id, role: row.role } };
    } catch (err) {
      logError('auth', err);
      return status(500, { code: 'DB_ERROR' });
    }
  });

// Dipakai rute admin (Tugas 6): harus superadmin, selain itu 403.
// Tipe Elysia menandai hasil derive sebagai opsional di beforeHandle, jadi
// pengecekan `!user` tetap ditulis walau authPlugin sudah menjaminnya.
export const requireAdmin = new Elysia({ name: 'requireAdmin' })
  .use(authPlugin)
  .onBeforeHandle({ as: 'scoped' }, ({ user, status }) => {
    if (!user) return status(401, { code: 'UNAUTHORIZED' });
    if (user.role !== 'superadmin') return status(403, { code: 'FORBIDDEN' });
  });

// Rute baca dashboard: superadmin dan observer. Driver ditolak.
export const requireDashboard = new Elysia({ name: 'requireDashboard' })
  .use(authPlugin)
  .onBeforeHandle({ as: 'scoped' }, ({ user, status }) => {
    if (!user) return status(401, { code: 'UNAUTHORIZED' });
    if (user.role !== 'superadmin' && user.role !== 'observer') {
      return status(403, { code: 'FORBIDDEN' });
    }
  });
