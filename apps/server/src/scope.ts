// Scope cabang untuk role observer. Dibaca dari DB setiap request (bukan dari
// token), jadi pencabutan cabang langsung berlaku. Role lain tidak dibatasi.
import { eq, inArray } from 'drizzle-orm';
import { db } from './db';
import { userBranches, users } from './db/schema';

export type ObserverScope = { allBranches: boolean; branches: string[] };

/** `all_branches` menang; selain itu daftar cabang dari user_branches. */
export async function getObserverScope(userId: string): Promise<ObserverScope> {
  const [row] = await db
    .select({ allBranches: users.allBranches })
    .from(users)
    .where(eq(users.id, userId));
  if (row?.allBranches) return { allBranches: true, branches: [] };
  const rows = await db
    .select({ branch: userBranches.branch })
    .from(userBranches)
    .where(eq(userBranches.userId, userId));
  return { allBranches: false, branches: rows.map((r) => r.branch) };
}

/** Id driver dalam scope; null = tanpa batas (semua cabang). */
export async function driverIdsInScope(scope: ObserverScope): Promise<string[] | null> {
  if (scope.allBranches) return null;
  if (scope.branches.length === 0) return [];
  const rows = await db
    .select({ id: users.id })
    .from(users)
    .where(inArray(users.branch, scope.branches));
  return rows.map((r) => r.id);
}
