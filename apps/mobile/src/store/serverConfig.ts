// Alamat server API bisa diubah saat runtime untuk uji coba (tunnel publik),
// dipersist di SecureStore. Build produksi menyembunyikan pengaturannya.
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { API_URL } from '../config';
import { secureStoreBackend, type StorageBackend } from '../lib/storage';

export const SERVER_STORAGE_KEY = 'catat-bbm-server';
export const ALLOW_SERVER_CONFIG = process.env.EXPO_PUBLIC_ALLOW_SERVER_CONFIG === '1';

/** URL valid tanpa spasi/trailing slash, atau null. Hanya http/https. */
export function normalizeServerUrl(raw: string): string | null {
  const value = raw.trim().replace(/\/+$/, '');
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return value;
  } catch {
    return null;
  }
}

/**
 * URL API aktif: pengaturan runtime bila diizinkan build ini, selain itu
 * default build. URL tunnel dari build trial tidak boleh terbawa ke produksi.
 */
export function resolveApiBaseUrl(
  baseUrl: string | null,
  allowRuntime = ALLOW_SERVER_CONFIG,
): string {
  const active = allowRuntime ? baseUrl : null;
  return (active ?? API_URL).replace(/\/+$/, '');
}

export type ServerConfigState = {
  baseUrl: string | null;
  hydrated: boolean;
  setBaseUrl: (raw: string) => void;
  reset: () => Promise<void>;
  hydrate: () => Promise<void>;
};

export function createServerConfigStore(backend: StorageBackend = secureStoreBackend) {
  const store = create<ServerConfigState>()(
    persist(
      (set, get) => ({
        baseUrl: null,
        hydrated: false,
        setBaseUrl: (raw) => {
          const normalized = normalizeServerUrl(raw);
          if (!normalized) throw new Error('INVALID_SERVER_URL');
          set({ baseUrl: normalized });
        },
        reset: async () => {
          set({ baseUrl: null });
          await backend.removeItem(SERVER_STORAGE_KEY);
        },
        hydrate: async () => {
          if (get().hydrated) return;
          await store.persist.rehydrate();
          set({ hydrated: true });
        },
      }),
      {
        name: SERVER_STORAGE_KEY,
        storage: createJSONStorage(() => backend),
        partialize: (state) => ({ baseUrl: state.baseUrl }),
        skipHydration: true,
      },
    ),
  );
  return store;
}

export const useServerConfigStore = createServerConfigStore();

/** URL API yang dipakai semua pemanggil jaringan saat ini. */
export function getApiBaseUrl(): string {
  return resolveApiBaseUrl(useServerConfigStore.getState().baseUrl);
}
