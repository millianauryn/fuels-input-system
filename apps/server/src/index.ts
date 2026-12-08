// Aplikasi Elysia: mount semua rute. Rute tugas berikutnya ditambahkan di sini.
import { Elysia } from 'elysia';
import { authRoutes } from './routes/auth';
import { meRoutes } from './routes/me';
import { profileCodeRoutes } from './routes/profileCodes';
import { refuelRoutes } from './routes/refuels';
import { vehicleRoutes } from './routes/vehicles';

export const app = new Elysia()
  .use(authRoutes)
  .use(meRoutes)
  .use(refuelRoutes)
  .use(profileCodeRoutes)
  .use(vehicleRoutes);

if (import.meta.main) {
  const port = Number(process.env.PORT ?? 3000);
  app.listen(port);
  console.log(`server jalan di http://localhost:${port}`);
}
