// Kompresi foto sebelum disimpan: sisi terpanjang 1600px, JPEG kualitas 0.7.
// Output selalu JPEG (.jpg) supaya upload dan salinan persisten seragam.
import { manipulateAsync, SaveFormat, type Action } from 'expo-image-manipulator';

const MAX_SIDE = 1600;
const QUALITY = 0.7;

/** Aksi resize agar sisi terpanjang 1600px; null bila dimensi sudah cukup kecil. */
function resizeAction(width?: number, height?: number): Action | null {
  const hasWidth = !!width && width > 0;
  const hasHeight = !!height && height > 0;

  if (hasWidth && hasHeight) {
    if (Math.max(width, height) <= MAX_SIDE) return null;
    return width >= height ? { resize: { width: MAX_SIDE } } : { resize: { height: MAX_SIDE } };
  }
  // Satu dimensi (atau tidak ada) diketahui: batasi dimensi yang ada, atau lebar default.
  if (hasWidth) return width > MAX_SIDE ? { resize: { width: MAX_SIDE } } : null;
  if (hasHeight) return height > MAX_SIDE ? { resize: { height: MAX_SIDE } } : null;
  return { resize: { width: MAX_SIDE } };
}

/**
 * Kompres gambar lokal menjadi JPEG. `width`/`height` dari hasil image-picker
 * dipakai agar aspek rasio terjaga; salah satu dimensi saja juga didukung.
 */
export async function compressImage(uri: string, width?: number, height?: number): Promise<string> {
  const action = resizeAction(width, height);
  const result = await manipulateAsync(uri, action ? [action] : [], {
    compress: QUALITY,
    format: SaveFormat.JPEG,
  });
  return result.uri;
}
