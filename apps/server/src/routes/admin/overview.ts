// GET /admin/overview — KPI armada bulan berjalan (bulan lokal server).
// Semua agregasi dihitung dari pengisian bulan ini; baris per driver-vehicle
// menyertakan kendaraan ter-assign walau belum ada pengisian (angka nol).
import { Elysia } from 'elysia';
import { and, eq, gte, inArray, isNotNull, isNull, lt } from 'drizzle-orm';
import { db } from '../../db';
import { refuels, users, vehicles } from '../../db/schema';
import { authPlugin, requireDashboard } from '../../plugins/auth';
import { logError } from '../../log';
import { driverIdsInScope, getObserverScope } from '../../scope';

const round2 = (value: number) => Math.round(value * 100) / 100;

export const adminOverviewRoutes = new Elysia({ prefix: '/overview' })
  .use(authPlugin)
  .use(requireDashboard)
  .get('/', async ({ user, set }) => {
    try {
      const now = new Date();
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      const end = new Date(now.getFullYear(), now.getMonth() + 1, 1);

      // Observer dibatasi cabangnya; superadmin tanpa batas. Scope dibaca dari
      // DB, bukan token, sehingga pencabutan langsung berlaku.
      const scope = user.role === 'observer' ? await getObserverScope(user.id) : null;
      const driverIds = scope ? await driverIdsInScope(scope) : null;
      const branches = scope && !scope.allBranches ? scope.branches : null;

      const [monthRows, fleet] = await Promise.all([
        db
          .select({
            vehicleId: refuels.vehicleId,
            kmStart: refuels.kmStart,
            kmEnd: refuels.kmEnd,
            liters: refuels.liters,
            cost: refuels.cost,
            refuelAt: refuels.refuelAt,
            photoStart: refuels.photoStart,
            photoEnd: refuels.photoEnd,
            photoReceipt: refuels.photoReceipt,
          })
          .from(refuels)
          .where(
            and(
              gte(refuels.refuelAt, start),
              lt(refuels.refuelAt, end),
              isNull(refuels.archivedAt),
              driverIds ? inArray(refuels.driverId, driverIds) : undefined,
            ),
          ),
        db
          .select({
            vehicleId: vehicles.id,
            driverId: vehicles.driverId,
            driverName: users.name,
            driverUsername: users.username,
            driverBranch: users.branch,
            driverArea: users.area,
            plateNumber: vehicles.plateNumber,
            vehicleBrand: vehicles.brand,
            vehicleType: vehicles.vehicleType,
          })
          .from(vehicles)
          .leftJoin(users, eq(vehicles.driverId, users.id))
          .where(
            and(
              isNotNull(vehicles.driverId),
              branches ? inArray(users.branch, branches) : undefined,
            ),
          ),
      ]);

      const byVehicle = new Map<string, typeof monthRows>();
      for (const row of monthRows) {
        const list = byVehicle.get(row.vehicleId) ?? [];
        list.push(row);
        byVehicle.set(row.vehicleId, list);
      }

      let totalKm = 0;
      let totalLiters = 0;
      let totalSpend = 0;
      for (const row of monthRows) {
        totalKm += row.kmEnd - row.kmStart;
        totalLiters += Number(row.liters);
        totalSpend += Number(row.cost);
      }

      const perDriver = fleet
        .map((vehicle) => {
          const rows = byVehicle.get(vehicle.vehicleId) ?? [];
          let km = 0;
          let liters = 0;
          let spend = 0;
          let lastRefuelAt: Date | null = null;
          let pendingPhotos = 0;
          for (const row of rows) {
            km += row.kmEnd - row.kmStart;
            liters += Number(row.liters);
            spend += Number(row.cost);
            if (!lastRefuelAt || row.refuelAt > lastRefuelAt) lastRefuelAt = row.refuelAt;
            if (!row.photoStart || !row.photoEnd || !row.photoReceipt) pendingPhotos += 1;
          }
          return {
            // vehicleId dipakai web untuk link baris → /refuels?vehicleId=.
            vehicleId: vehicle.vehicleId,
            driverId: vehicle.driverId,
            driverName: vehicle.driverName,
            driverUsername: vehicle.driverUsername,
            driverBranch: vehicle.driverBranch,
            driverArea: vehicle.driverArea,
            plateNumber: vehicle.plateNumber,
            vehicleBrand: vehicle.vehicleBrand,
            vehicleType: vehicle.vehicleType,
            totalKm: km,
            totalLiters: round2(liters),
            totalSpend: Math.round(spend),
            avgEfficiency: liters > 0 ? round2(km / liters) : null,
            lastRefuelAt,
            pendingPhotos,
          };
        })
        .sort((a, b) => (a.driverName ?? '').localeCompare(b.driverName ?? ''));

      return {
        monthSpend: Math.round(totalSpend),
        monthLiters: round2(totalLiters),
        avgEfficiency: totalLiters > 0 ? round2(totalKm / totalLiters) : null,
        perDriver,
      };
    } catch (err) {
      logError('admin/overview', err);
      set.status = 500;
      return { code: 'DB_ERROR' };
    }
  });
