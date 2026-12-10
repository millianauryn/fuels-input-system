// Deteksi unique violation dari error Drizzle. Drizzle membungkus error driver
// sebagai DrizzleQueryError: field mysql2 (code, errno, sqlMessage) ada di
// `cause`, bukan di error teratas. Rantai cause ditelusuri terbatas.

const MAX_CAUSE_DEPTH = 5;

type ErrorLike = {
  code?: unknown;
  errno?: unknown;
  sqlMessage?: unknown;
  message?: unknown;
  cause?: unknown;
};

// Mengembalikan teks pesan duplikat (berisi nama key, mis.
// "vehicles_driver_id_unique") atau null bila bukan unique violation.
export function duplicateKey(err: unknown): string | null {
  let current: unknown = err;
  for (let depth = 0; depth < MAX_CAUSE_DEPTH && current; depth += 1) {
    const e = current as ErrorLike;
    if (e.code === 'ER_DUP_ENTRY' || e.errno === 1062) {
      const sqlMessage = typeof e.sqlMessage === 'string' ? e.sqlMessage : '';
      const message = typeof e.message === 'string' ? e.message : '';
      return `${sqlMessage} ${message}`;
    }
    current = e.cause;
  }
  return null;
}

// `key` adalah potongan nama kolom/index, mis. 'username', 'driver_id'.
export function isDuplicate(err: unknown, key?: string): boolean {
  const text = duplicateKey(err);
  if (text === null) return false;
  return key === undefined || text.includes(key);
}
