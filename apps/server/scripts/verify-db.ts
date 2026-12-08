// Verifikasi lapisan data: 6 tabel ada, app_config tepat 1 baris, superadmin ada.
// Keluar non-zero dengan pesan jelas bila ada yang kurang.
import { createConnection } from 'mysql2/promise';

const EXPECTED_TABLES = [
  'users',
  'vehicles',
  'refuels',
  'profile_edit_codes',
  'audit_logs',
  'app_config',
];

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('GAGAL: DATABASE_URL belum diisi (salin .env.example ke .env).');
  process.exit(1);
}

const conn = await createConnection(url);
const problems: string[] = [];

try {
  const [tables] = await conn.query<any[]>(
    'select table_name as name from information_schema.tables where table_schema = database()',
  );
  const existing = new Set(tables.map((t) => String(t.name).toLowerCase()));
  const missing = EXPECTED_TABLES.filter((t) => !existing.has(t));
  if (missing.length > 0) problems.push(`tabel hilang: ${missing.join(', ')}`);

  if (!missing.includes('app_config')) {
    const [rows] = await conn.query<any[]>('select count(*) as n from app_config');
    const n = Number(rows[0].n);
    if (n !== 1) problems.push(`app_config harus tepat 1 baris, sekarang ${n}`);
  }

  if (!missing.includes('users')) {
    const [rows] = await conn.query<any[]>(
      "select count(*) as n from users where role = 'superadmin'",
    );
    const n = Number(rows[0].n);
    if (n < 1) problems.push('superadmin belum ada (jalankan `bun run seed`)');
    else console.log(`superadmin: ${n}`);
  }
} finally {
  await conn.end();
}

if (problems.length > 0) {
  console.error(`GAGAL: ${problems.join('; ')}`);
  process.exit(1);
}

console.log(`OK: ${EXPECTED_TABLES.length} tabel, 1 baris app_config, superadmin ada.`);
