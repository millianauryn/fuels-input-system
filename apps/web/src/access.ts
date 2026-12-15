// Aturan akses dashboard per role, dipisah dari komponen agar bisa dites.
export const OBSERVER_PATHS = ['/', '/refuels'] as const;

export function canAccessPath(role: string | undefined, path: string): boolean {
  if (role !== 'observer') return true;
  return (OBSERVER_PATHS as readonly string[]).includes(path);
}

export function canSeeMenu(role: string | undefined, to: string): boolean {
  return canAccessPath(role, to);
}
