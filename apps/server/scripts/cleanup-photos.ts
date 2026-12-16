// Hapus foto server yang lebih dari 2 tahun dari waktu pengisian.
// Jalankan manual atau lewat cron: bun run photos:cleanup
import { cleanupExpiredPhotos } from '../src/photoRetention';

const result = await cleanupExpiredPhotos();
console.log(
  `[photos:cleanup] scanned=${result.scannedRefuels} deletedPhotos=${result.deletedPhotos} updatedRefuels=${result.updatedRefuels}`,
);
process.exit(0);
