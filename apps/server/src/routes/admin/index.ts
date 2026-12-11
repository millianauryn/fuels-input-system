// Satu instance rute admin yang di-mount di src/index.ts. Setiap grup
// memasang authPlugin + requireAdmin sendiri (pola yang sama dengan auth.test).
import { Elysia } from 'elysia';
import { adminAppConfigRoutes } from './appConfig';
import { adminAuditLogRoutes } from './auditLogs';
import { adminDriverRoutes } from './drivers';
import { adminOverviewRoutes } from './overview';
import { adminProfileCodeRoutes } from './profileCodes';
import { adminRefuelRoutes } from './refuels';
import { adminUserRoutes } from './users';
import { adminVehicleRoutes } from './vehicles';

export const adminRoutes = new Elysia({ prefix: '/admin' })
  .use(adminUserRoutes)
  .use(adminDriverRoutes)
  .use(adminVehicleRoutes)
  .use(adminOverviewRoutes)
  .use(adminAuditLogRoutes)
  .use(adminProfileCodeRoutes)
  .use(adminRefuelRoutes)
  .use(adminAppConfigRoutes);
