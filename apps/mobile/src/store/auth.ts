// Store auth: token + user + kendaraan, dipersist ke SecureStore.
// Password tidak pernah disimpan.
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { ApiError, apiFetch } from '../api/client';
import { secureStoreBackend, type StorageBackend } from '../lib/storage';

export const AUTH_STORAGE_KEY = 'catat-bbm-auth';

export type AuthUser = {
  id: string;
  name: string;
  username: string;
  role: 'superadmin' | 'driver' | 'observer';
  branch?: string;
  area?: string;
};

// Bentuk kartu kendaraan sesuai GET /me (Task 3).
export type VehicleCard = {
  id: string;
  plateNumber: string;
  brand: string;
  year: number;
  chassisNumber: string;
  vehicleType: string;
  transmission: 'manual' | 'matic';
  notes: string;
  initialKm: number;
  driverId: string | null;
  // GET /me hanya mengirim kendaraan aktif; respons PATCH membawa nilai asli.
  active?: boolean;
};

type LoginResponse = { token: string; user: AuthUser };
type MeResponse = { user: AuthUser; vehicle: VehicleCard | null };

export type AuthState = {
  token: string | null;
  user: AuthUser | null;
  vehicle: VehicleCard | null;
  hydrated: boolean;
  error: string | null;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  hydrate: () => Promise<void>;
  /** Segarkan kartu kendaraan dari GET /me tanpa menimpa field yang tidak dikirim. */
  refreshMe: () => Promise<void>;
};

export function createAuthStore(backend: StorageBackend = secureStoreBackend) {
  const store = create<AuthState>()(
    persist(
      (set, get) => ({
        token: null,
        user: null,
        vehicle: null,
        hydrated: false,
        error: null,

        login: async (username, password) => {
          set({ error: null });
          try {
            const session = await apiFetch<LoginResponse>('/auth/login', {
              method: 'POST',
              body: { username: username.trim().toUpperCase(), password },
            });
            // Observer/superadmin memakai dashboard web, bukan aplikasi driver.
            if (session.user.role !== 'driver') throw new ApiError('FORBIDDEN_ROLE', 403);
            // Token harus sudah di store sebelum /me agar bearer terkirim.
            set({ token: session.token, user: session.user });
            const me = await apiFetch<MeResponse>('/me');
            set({ user: me.user, vehicle: me.vehicle });
          } catch (err) {
            // Koneksi putus bukan bukti sesi tidak sah; token dipertahankan.
            if ((err as { code?: string }).code !== 'NETWORK_ERROR') {
              set({ token: null, user: null, vehicle: null });
            }
            set({ error: err instanceof Error ? err.message : 'LOGIN_FAILED' });
            throw err;
          }
        },

        logout: async () => {
          set({ token: null, user: null, vehicle: null, error: null });
          // Persist menulis state kosong saat set(); hapus key setelahnya.
          await backend.removeItem(AUTH_STORAGE_KEY);
        },

        hydrate: async () => {
          if (get().hydrated) return;
          await store.persist.rehydrate();
          set({ hydrated: true });
        },

        refreshMe: async () => {
          if (!get().token) return;
          try {
            const me = await apiFetch<MeResponse>('/me');
            const existing = get().vehicle;
            // /me boleh tidak mengirim semua field kartu (mis. active): merge
            // mempertahankan nilai lama. user tidak ditimpa di sini.
            set({
              // /me mengirim vehicle null bila kendaraan nonaktif/tidak
              // ter-assign: kartu lama wajib dibersihkan, bukan dipertahankan.
              vehicle: me.vehicle ? { ...(existing ?? {}), ...me.vehicle } : null,
            });
          } catch {
            // Offline / sesi bermasalah: data lokal tetap dipakai; 401 sudah logout.
          }
        },
      }),
      {
        name: AUTH_STORAGE_KEY,
        storage: createJSONStorage(() => backend),
        partialize: (state) => ({
          token: state.token,
          user: state.user,
          vehicle: state.vehicle,
        }),
        skipHydration: true,
      },
    ),
  );

  return store;
}

export const useAuthStore = createAuthStore();
