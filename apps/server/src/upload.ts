// Simpan file unggahan. Default: uploads/ di root repo (sudah di-gitignore),
// path DB relatif terhadap folder itu tanpa prefix `uploads/`. Bila SeaweedFS
// (S3) dikonfigurasi lewat env, file ditulis ke bucket dan dibaca dari sana;
// file lama di disk tetap disajikan sebagai cadangan.
import { S3Client } from 'bun';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';

const UPLOADS = resolve(import.meta.dir, '../../../uploads');

const S3_ENDPOINT = process.env.S3_ENDPOINT;
const S3_BUCKET = process.env.S3_BUCKET ?? 'catat-bbm';
const S3_ACCESS_KEY_ID = process.env.S3_ACCESS_KEY_ID;
const S3_SECRET_ACCESS_KEY = process.env.S3_SECRET_ACCESS_KEY;

if (S3_ENDPOINT && (!S3_ACCESS_KEY_ID || !S3_SECRET_ACCESS_KEY)) {
  throw new Error('S3_ENDPOINT diisi tetapi S3_ACCESS_KEY_ID/S3_SECRET_ACCESS_KEY kosong.');
}

const s3 = S3_ENDPOINT
  ? new S3Client({
      endpoint: S3_ENDPOINT,
      bucket: S3_BUCKET,
      accessKeyId: S3_ACCESS_KEY_ID!,
      secretAccessKey: S3_SECRET_ACCESS_KEY!,
    })
  : null;

export const objectStorageEnabled = (): boolean => s3 !== null;

/** Path relatif yang aman: tidak absolut, tanpa `..`, tanpa NUL. */
export function isSafeRelPath(relPath: string): boolean {
  if (!relPath || relPath.includes('\0') || relPath.includes('\\')) return false;
  if (relPath.startsWith('/')) return false;
  return !relPath.split('/').some((part) => part === '..');
}

export async function saveUpload(file: File, relPath: string): Promise<string> {
  if (!isSafeRelPath(relPath)) {
    throw new Error(`path upload tidak aman: ${relPath}`);
  }

  if (s3) {
    await s3.write(relPath, file, { type: file.type });
    return relPath;
  }

  const target = resolve(UPLOADS, relPath);
  // Path dengan `..` atau absolut yang keluar dari uploads/ ditolak.
  if (!target.startsWith(UPLOADS + sep)) {
    throw new Error(`path upload di luar uploads/: ${relPath}`);
  }
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, new Uint8Array(await file.arrayBuffer()));
  return relPath;
}

/**
 * Hapus satu file dari storage aktif. Bila S3 aktif, objek bucket dihapus
 * dulu (error diteruskan supaya pemanggil tidak mengosongkan path DB),
 * lalu salinan disk lama ikut dibersihkan bila ada.
 */
export async function deleteUpload(relPath: string): Promise<void> {
  if (!isSafeRelPath(relPath)) {
    throw new Error(`path upload tidak aman: ${relPath}`);
  }
  if (s3) {
    await s3.file(relPath).delete();
  }
  const target = resolve(UPLOADS, relPath);
  if (!target.startsWith(UPLOADS + sep)) {
    throw new Error(`path upload di luar uploads/: ${relPath}`);
  }
  await rm(target, { force: true });
}

/** Stream objek dari bucket, atau null bila tidak ada / object storage mati. */
export async function readUploadObject(
  relPath: string,
): Promise<ReadableStream<Uint8Array> | null> {
  if (!s3 || !isSafeRelPath(relPath)) return null;
  try {
    const file = s3.file(relPath);
    if (!(await file.exists())) return null;
    return file.stream() as ReadableStream<Uint8Array>;
  } catch {
    // Bucket tidak terjangkau: biarkan route jatuh ke file disk.
    return null;
  }
}
