// Autentikasi bearer: token JWT 7 hari, payload {id, role}.
import { Elysia } from 'elysia';
import { jwt } from '@elysiajs/jwt';

const secret = process.env.JWT_SECRET;
if (!secret) throw new Error('JWT_SECRET belum diisi (salin .env.example ke .env).');

export const jwtPlugin = new Elysia({ name: 'jwt' }).use(
  jwt({ name: 'jwt', secret, exp: '7d' }),
);

// Mengisi context.user = {id, role}; tanpa token / token tidak sah → 401.
export const authPlugin = new Elysia({ name: 'auth' })
  .use(jwtPlugin)
  .derive({ as: 'scoped' }, async ({ headers, jwt, status }) => {
    const header = headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    const payload = token ? await jwt.verify(token) : false;
    const role = payload ? payload.role : undefined;
    if (!payload || typeof payload.id !== 'string' || (role !== 'driver' && role !== 'superadmin')) {
      return status(401, { code: 'UNAUTHORIZED' });
    }
    return { user: { id: payload.id, role } };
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
