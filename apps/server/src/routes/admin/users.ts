// Endpoint admin user: list, buat, dan patch. Tidak ada hard delete (ruling):
// menonaktifkan = PATCH {active:false}. Password tidak pernah dikembalikan dan
// tidak pernah masuk audit log.
import { Elysia, t } from 'elysia';
import { randomUUID } from 'node:crypto';
import { hash } from 'bcryptjs';
import { and, eq, inArray } from 'drizzle-orm';
import { db } from '../../db';
import { isDuplicate } from '../../db/duplicates';
import { logAudit } from '../../db/audit';
import { users, userBranches } from '../../db/schema';
import { authPlugin, requireAdmin, requireDashboard } from '../../plugins/auth';
import { logError } from '../../log';
import { getObserverScope } from '../../scope';

const ROLES = ['superadmin', 'driver', 'observer'] as const;
type Role = (typeof ROLES)[number];
const isRole = (value: string): value is Role => ROLES.includes(value as Role);
const normalizeBranches = (values: string[] | undefined): string[] => [
  ...new Set((values ?? []).map((value) => value.trim()).filter(Boolean)),
];

// Kolom publik: password_hash tidak pernah keluar dari rute ini.
const publicUser = {
  id: users.id,
  name: users.name,
  username: users.username,
  role: users.role,
  branch: users.branch,
  area: users.area,
  allBranches: users.allBranches,
  active: users.active,
  createdAt: users.createdAt,
};

export const adminUserRoutes = new Elysia({ prefix: '/users' })
  .use(authPlugin)
  .use(requireDashboard)
  .get(
    '/',
    async ({ user, query, set }) => {
      try {
        if (query.role !== undefined && !isRole(query.role)) {
          set.status = 422;
          return { code: 'VALIDATION_ERROR' };
        }
        // Observer hanya melihat user di cabangnya (lookup riwayat transaksi).
        const scope = user.role === 'observer' ? await getObserverScope(user.id) : null;
        const branches = scope && !scope.allBranches ? scope.branches : null;
        const rows = await db
          .select(publicUser)
          .from(users)
          .where(
            and(
              query.role ? eq(users.role, query.role) : undefined,
              branches ? inArray(users.branch, branches) : undefined,
            ),
          );
        const links = rows.length
          ? await db
              .select({ userId: userBranches.userId, branch: userBranches.branch })
              .from(userBranches)
              .where(inArray(userBranches.userId, rows.map((r) => r.id)))
          : [];
        const byUser = new Map<string, string[]>();
        for (const link of links) {
          byUser.set(link.userId, [...(byUser.get(link.userId) ?? []), link.branch]);
        }
        return rows.map((row) => ({ ...row, branches: byUser.get(row.id) ?? [] }));
      } catch (err) {
        logError('admin/users', err);
        set.status = 500;
        return { code: 'DB_ERROR' };
      }
    },
    { query: t.Object({ role: t.Optional(t.String()) }) },
  )
  // Semua rute setelah ini hanya superadmin.
  .use(requireAdmin)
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
          // Scope cabang hanya untuk observer; all_branches menang.
          const allBranches = role === 'observer' && body.allBranches === true;
          const branches = role === 'observer' && !allBranches ? normalizeBranches(body.branches) : [];
          await tx.insert(users).values({
            id,
            role,
            name,
            username,
            passwordHash,
            branch,
            area,
            allBranches,
            active: true,
          });
          if (branches.length > 0) {
            await tx
              .insert(userBranches)
              .values(branches.map((value) => ({ id: randomUUID(), userId: id, branch: value })));
          }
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
              all_branches: { before: null, after: allBranches },
              observer_branches: { before: null, after: branches },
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
        branches: t.Optional(t.Array(t.String())),
        allBranches: t.Optional(t.Boolean()),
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
            allBranches?: boolean;
            tokenVersion?: number;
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
            // Reset password membatalkan semua token lama user itu.
            updates.tokenVersion = row.tokenVersion + 1;
            changes.password_changed = { before: null, after: true };
          }

          // Scope cabang observer: all_branches menang; role lain selalu kosong.
          const currentBranchRows = await tx
            .select({ branch: userBranches.branch })
            .from(userBranches)
            .where(eq(userBranches.userId, row.id));
          const currentBranches = currentBranchRows.map((item) => item.branch).sort();
          const effectiveRole = updates.role ?? row.role;
          let nextAllBranches =
            body.allBranches !== undefined ? body.allBranches : row.allBranches;
          let nextBranches =
            body.branches !== undefined ? normalizeBranches(body.branches) : currentBranches;
          if (effectiveRole !== 'observer') {
            nextAllBranches = false;
            nextBranches = [];
          }
          if (nextAllBranches !== row.allBranches) {
            updates.allBranches = nextAllBranches;
            changes.all_branches = { before: row.allBranches, after: nextAllBranches };
          }
          const sortedNextBranches = [...nextBranches].sort();
          const branchesChanged =
            JSON.stringify(sortedNextBranches) !== JSON.stringify(currentBranches);
          if (branchesChanged) {
            changes.observer_branches = {
              before: currentBranches,
              after: sortedNextBranches,
            };
          }

          if (Object.keys(updates).length === 0 && !branchesChanged) {
            const [same] = await tx.select(publicUser).from(users).where(eq(users.id, row.id));
            return { http: 200, body: same };
          }

          if (Object.keys(updates).length > 0) {
            await tx.update(users).set(updates).where(eq(users.id, row.id));
          }
          if (branchesChanged) {
            await tx.delete(userBranches).where(eq(userBranches.userId, row.id));
            if (sortedNextBranches.length > 0) {
              await tx
                .insert(userBranches)
                .values(sortedNextBranches.map((value) => ({ id: randomUUID(), userId: row.id, branch: value })));
            }
          }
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
        branches: t.Optional(t.Array(t.String())),
        allBranches: t.Optional(t.Boolean()),
      }),
    },
  );
