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
  phone: users.phone,
  role: users.role,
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
      const phone = body.phone.trim();
      const role = body.role;
      if (!name.trim() || !phone || !body.password || !isRole(role)) {
        set.status = 422;
        return { code: 'VALIDATION_ERROR' };
      }

      try {
        const outcome = await db.transaction(async (tx) => {
          const [existing] = await tx
            .select({ id: users.id })
            .from(users)
            .where(eq(users.phone, phone));
          if (existing) return { http: 422, body: { code: 'PHONE_TAKEN' } };
          if (body.password.length < 6) return { http: 422, body: { code: 'VALIDATION_ERROR' } };
          const passwordHash = await hash(body.password, 10);

          const id = randomUUID();
          await tx.insert(users).values({
            id,
            role,
            name,
            phone,
            passwordHash,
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
              phone: { before: null, after: phone },
              role: { before: null, after: role },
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
        if (isDuplicate(err, 'phone')) {
          set.status = 422;
          return { code: 'PHONE_TAKEN' };
        }
        logError('admin/users', err);
        set.status = 500;
        return { code: 'DB_ERROR' };
      }
    },
    {
      body: t.Object({
        name: t.String(),
        phone: t.String(),
        password: t.String(),
        role: t.String(),
      }),
    },
  )
  .patch(
    '/:id',
    async ({ user, params, body, set }) => {
      const phone = body.phone?.trim();
      const role = body.role;
      if (body.name !== undefined && !body.name.trim()) {
        set.status = 422;
        return { code: 'VALIDATION_ERROR' };
      }
      if (phone !== undefined && !phone) {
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

          if (phone !== undefined && phone !== row.phone) {
            const [taken] = await tx
              .select({ id: users.id })
              .from(users)
              .where(eq(users.phone, phone));
            if (taken) return { http: 422, body: { code: 'PHONE_TAKEN' } };
          }

          const changes: Record<string, { before: unknown; after: unknown }> = {};
          const updates: {
            name?: string;
            phone?: string;
            role?: Role;
            active?: boolean;
            passwordHash?: string;
          } = {};
          if (body.name !== undefined && body.name !== row.name) {
            updates.name = body.name;
            changes.name = { before: row.name, after: body.name };
          }
          if (phone !== undefined && phone !== row.phone) {
            updates.phone = phone;
            changes.phone = { before: row.phone, after: phone };
          }
          if (role !== undefined && role !== row.role) {
            updates.role = role;
            changes.role = { before: row.role, after: role };
          }
          if (body.active !== undefined && body.active !== row.active) {
            updates.active = body.active;
            changes.active = { before: row.active, after: body.active };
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
        if (isDuplicate(err, 'phone')) {
          set.status = 422;
          return { code: 'PHONE_TAKEN' };
        }
        logError('admin/users', err);
        set.status = 500;
        return { code: 'DB_ERROR' };
      }
    },
    {
      body: t.Object({
        name: t.Optional(t.String()),
        phone: t.Optional(t.String()),
        role: t.Optional(t.String()),
        active: t.Optional(t.Boolean()),
        password: t.Optional(t.String()),
      }),
    },
  );
