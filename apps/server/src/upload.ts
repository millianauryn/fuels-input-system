// Simpan file unggahan ke uploads/ (root repo, sudah di-gitignore). Path yang
// disimpan di DB relatif terhadap folder itu, tanpa prefix `uploads/`.
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';

const UPLOADS = resolve(import.meta.dir, '../../../uploads');

export async function saveUpload(file: File, relPath: string): Promise<string> {
  const target = resolve(UPLOADS, relPath);
  // Path dengan `..` atau absolut yang keluar dari uploads/ ditolak.
  if (!target.startsWith(UPLOADS + sep)) {
    throw new Error(`path upload di luar uploads/: ${relPath}`);
  }
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, new Uint8Array(await file.arrayBuffer()));
  return relPath;
}
