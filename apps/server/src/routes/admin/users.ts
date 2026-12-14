// Endpoint admin user: list, buat, dan patch. Tidak ada hard delete (ruling):
// menonaktifkan = PATCH {active:false}. Password tidak pernah dikembalikan dan
// tidak pernah masuk audit log.
import { Elysia, t } from 'elysia';
import { randomUUID } from 'node:crypto';
import { hash } from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { db } from '../../db';
import { isDuplicate } from '../../db/duplicates';
import { logAudit } from '../../db/audit';
import { users } from '../../db/schema';
import { authPlugin, requireAdmin } from '../../plugins/auth';
import { logError } from '../../log';

const ROLES = ['superadmin', 'driver'] as const;
type Role = (typeof ROLES)[number];
const isRole = (value: string): value is Role => ROLES.includes(value as Role);

// Kolom publik: password_hash tidak pernah keluar dari rute ini.
const publicUser = {
  id: users.id,
  name: users.name,
  username: users.username,
  role: users.role,
  branch: users.branch,
  area: users.area,
  active: users.active,
  createdAt: users.createdAt,
};

export const adminUserRoutes = new Elysia({ prefix: '/users' })
  .use(authPlugin)
  .use(requireAdmin)
  .get(
    '/',
    async ({ query, set }) => {
      try {
        if (query.role !== undefined && !isRole(query.role)) {
          set.status = 422;
          return { code: 'VALIDATION_ERROR' };
        }
        return await db
          .select(publicUser)
          .from(users)
          .where(query.role ? eq(users.role, query.role) : undefined);
      } catch (err) {
        logError('admin/users', err);
        set.status = 500;
        return { code: 'DB_ERROR' };
      }
    },
    { query: t.Object({ role: t.Optional(t.String()) }) },
  )
  .post(
    '/',
    async ({ user, body, set }) => {
      const name = body.name;
      const username = body.username.trim();
      const role = body.role;
      if (!name.trim() || !username || !body.password || !isRole(role)) {
        set.status = 422;
        return { code: 'VALIDATION_ERROR' };
      }

      try {
        const outcome = await db.transaction(async (tx) => {
          const [existing] = await tx
            .select({ id: users.id })
            .from(users)
            .where(eq(users.username, username));
          if (existing) return { http: 422, body: { code: 'USERNAME_TAKEN' } };
          if (body.password.length < 6) return { http: 422, body: { code: 'VALIDATION_ERROR' } };
          const passwordHash = await hash(body.password, 10);

          const id = randomUUID();
          const branch = body.branch?.trim() ?? '';
          const area = body.area?.trim() ?? '';
          await tx.insert(users).values({
            id,
            role,
            name,
            username,
            passwordHash,
            branch,
            area,
            active: true,
          });
          await logAudit(
            user.id,
            user.role,
            'user',
            id,
            'create',
            {
              name: { before: null, after: name },
              username: { before: null, after: username },
              role: { before: null, after: role },
              branch: { before: null, after: branch },
              area: { before: null, after: area },
              active: { before: null, after: true },
              // Nilai/hash password tidak pernah dicatat.
              password_changed: { before: null, after: true },
            },
            tx,
          );
          const [row] = await tx.select(publicUser).from(users).where(eq(users.id, id));
          return { http: 201, body: row };
        });
        set.status = outcome.http;
        return outcome.body;
      } catch (err) {
        if (isDuplicate(err, 'username')) {
          set.status = 422;
          return { code: 'USERNAME_TAKEN' };
        }
        logError('admin/users', err);
        set.status = 500;
        return { code: 'DB_ERROR' };
      }
    },
    {
      body: t.Object({
        name: t.String(),
        username: t.String(),
        password: t.String(),
        role: t.String(),
        branch: t.Optional(t.String()),
        area: t.Optional(t.String()),
      }),
    },
  )
  .patch(
    '/:id',
    async ({ user, params, body, set }) => {
      const username = body.username?.trim();
      const role = body.role;
      if (body.name !== undefined && !body.name.trim()) {
        set.status = 422;
        return { code: 'VALIDATION_ERROR' };
      }
      if (username !== undefined && !username) {
        set.status = 422;
        return { code: 'VALIDATION_ERROR' };
      }
      if (role !== undefined && !isRole(role)) {
        set.status = 422;
        return { code: 'VALIDATION_ERROR' };
      }
      // Guard lockout diri: superadmin tidak boleh menonaktifkan atau menurunkan
      // role akunnya sendiri — authPlugin menolak token nonaktif/demosi per
      // request, jadi satu patch salah mengunci dashboard (shop satu-admin).
      // Edit diri yang aman (nama/HP/sandi) tetap boleh.
      if (
        params.id === user.id &&
        (body.active === false || (role !== undefined && role !== 'superadmin'))
      ) {
        set.status = 422;
        return { code: 'SELF_LOCKOUT' };
      }
      let passwordHash: string | undefined;
      if (body.password !== undefined) {
        if (!body.password || body.password.length < 6) {
          set.status = 422;
          return { code: 'VALIDATION_ERROR' };
        }
        passwordHash = await hash(body.password, 10);
      }

      try {
        const outcome = await db.transaction(async (tx) => {
          const [row] = await tx
            .select()
            .from(users)
            .where(eq(users.id, params.id))
            .for('update');
          if (!row) return { http: 404, body: { code: 'NOT_FOUND' } };

          if (username !== undefined && username !== row.username) {
            const [taken] = await tx
              .select({ id: users.id })
              .from(users)
              .where(eq(users.username, username));
            if (taken) return { http: 422, body: { code: 'USERNAME_TAKEN' } };
          }

          const changes: Record<string, { before: unknown; after: unknown }> = {};
          const updates: {
            name?: string;
            username?: string;
            role?: Role;
            active?: boolean;
            passwordHash?: string;
            branch?: string;
            area?: string;
          } = {};
          if (body.name !== undefined && body.name !== row.name) {
            updates.name = body.name;
            changes.name = { before: row.name, after: body.name };
          }
          if (username !== undefined && username !== row.username) {
            updates.username = username;
            changes.username = { before: row.username, after: username };
          }
          if (role !== undefined && role !== row.role) {
            updates.role = role;
            changes.role = { before: row.role, after: role };
          }
          if (body.active !== undefined && body.active !== row.active) {
            updates.active = body.active;
            changes.active = { before: row.active, after: body.active };
          }
          const branch = body.branch?.trim();
          if (branch !== undefined && branch !== row.branch) {
            updates.branch = branch;
            changes.branch = { before: row.branch, after: branch };
          }
          const area = body.area?.trim();
          if (area !== undefined && area !== row.area) {
            updates.area = area;
            changes.area = { before: row.area, after: area };
          }
          if (passwordHash !== undefined) {
            updates.passwordHash = passwordHash;
            changes.password_changed = { before: null, after: true };
          }

          if (Object.keys(updates).length === 0) {
            const [same] = await tx.select(publicUser).from(users).where(eq(users.id, row.id));
            return { http: 200, body: same };
          }

          await tx.update(users).set(updates).where(eq(users.id, row.id));
          const [updated] = await tx.select(publicUser).from(users).where(eq(users.id, row.id));
          await logAudit(user.id, user.role, 'user', row.id, 'update', changes, tx);
          return { http: 200, body: updated };
        });
        set.status = outcome.http;
        return outcome.body;
      } catch (err) {
        if (isDuplicate(err, 'username')) {
          set.status = 422;
          return { code: 'USERNAME_TAKEN' };
        }
        logError('admin/users', err);
        set.status = 500;
        return { code: 'DB_ERROR' };
      }
    },
    {
      body: t.Object({
        name: t.Optional(t.String()),
        username: t.Optional(t.String()),
        role: t.Optional(t.String()),
        active: t.Optional(t.Boolean()),
        password: t.Optional(t.String()),
        branch: t.Optional(t.String()),
        area: t.Optional(t.String()),
      }),
    },
  );
