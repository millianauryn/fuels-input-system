// Store auth diuji tanpa native module: expo-secure-store dan apiFetch di-mock,
// backend storage diganti peta in-memory.
/// <reference types="bun-types" />
import { beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test';

const AUTH_KEY = 'catat-bbm-auth';

const user = {
  id: 'u1',
  name: 'Budi Santoso',
  username: '081200000001',
  role: 'driver' as const,
};

const vehicle = {
  id: 'v1',
  plateNumber: 'B 1234 XY',
  brand: 'Toyota',
  year: 2020,
  chassisNumber: 'CH-1',
  vehicleType: 'Pickup',
  transmission: 'manual' as const,
  notes: '',
  initialKm: 1000,
  driverId: 'u1',
};

type ApiInit = { method?: string; body?: unknown };
type ApiHandler = (path: string, init?: ApiInit) => Promise<unknown>;

const calls: { path: string; init?: ApiInit }[] = [];
let apiHandler: ApiHandler = async () => {
  throw new Error('apiFetch not stubbed');
};

const apiFetchMock = mock((path: string, init?: ApiInit) => {
  calls.push({ path, init });
  return apiHandler(path, init);
});

class MockApiError extends Error {
  code: string;
  status: number;

  constructor(code: string, status = 400) {
    super(code);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
  }
}

mock.module('expo-secure-store', () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => {},
  deleteItemAsync: async () => {},
}));

mock.module('../api/client', () => ({
  apiFetch: apiFetchMock,
  ApiError: MockApiError,
}));

const memory = new Map<string, string>();
const memoryBackend = {
  getItem: async (key: string) => memory.get(key) ?? null,
  setItem: async (key: string, value: string) => {
    memory.set(key, value);
  },
  removeItem: async (key: string) => {
    memory.delete(key);
  },
};

let createAuthStore: typeof import('./auth').createAuthStore;

beforeAll(async () => {
  ({ createAuthStore } = await import('./auth'));
});

beforeEach(() => {
  memory.clear();
  calls.length = 0;
  apiFetchMock.mockClear();
  apiHandler = async () => {
    throw new Error('apiFetch not stubbed');
  };
});

describe('auth store', () => {
  it('login success sets token, user, vehicle; trims username; /me runs with token', async () => {
    const store = createAuthStore(memoryBackend);
    const atMe: { token: string | null } = { token: null };

    apiHandler = async (path) => {
      if (path === '/auth/login') return { token: 'tok-1', user };
      if (path === '/me') {
        atMe.token = store.getState().token;
        return { user, vehicle };
      }
      throw new Error(`unexpected path ${path}`);
    };

    await store.getState().login('  081200000001  ', 'rahasia');

    expect(store.getState().token).toBe('tok-1');
    expect(store.getState().user).toEqual(user);
    expect(store.getState().vehicle).toEqual(vehicle);
    expect(calls.map((c) => c.path)).toEqual(['/auth/login', '/me']);
    expect(calls[0]?.init).toMatchObject({
      method: 'POST',
      body: { username: '081200000001', password: 'rahasia' },
    });
    expect(atMe.token).toBe('tok-1');
  });

  it('never persists the password', async () => {
    apiHandler = async (path) =>
      path === '/auth/login' ? { token: 'tok-1', user } : { user, vehicle };
    const store = createAuthStore(memoryBackend);

    await store.getState().login('081200000001', 'rahasia');

    expect(memory.get(AUTH_KEY)).toBeDefined();
    expect(memory.get(AUTH_KEY)).not.toContain('rahasia');
  });

  it('login failure keeps token null, records error, rethrows', async () => {
    apiHandler = async () => {
      throw new MockApiError('WRONG_CREDENTIALS', 401);
    };
    const store = createAuthStore(memoryBackend);

    await expect(store.getState().login('0812', 'salah')).rejects.toMatchObject({
      code: 'WRONG_CREDENTIALS',
    });

    expect(store.getState().token).toBeNull();
    expect(store.getState().user).toBeNull();
    expect(store.getState().error).toBe('WRONG_CREDENTIALS');
  });

  it('rejects non-driver roles without storing a token', async () => {
    apiHandler = async () => ({ token: 'tok-x', user: { ...user, role: 'observer' as const } });
    const store = createAuthStore(memoryBackend);

    await expect(store.getState().login('OBSERVER1', 'pw')).rejects.toMatchObject({
      code: 'FORBIDDEN_ROLE',
    });

    expect(store.getState().token).toBeNull();
    expect(store.getState().user).toBeNull();
    // State kosong boleh dipersist, tapi token ditolak tidak boleh ikut tersimpan.
    expect(memory.get(AUTH_KEY) ?? '').not.toContain('tok-x');
  });

  it('logout clears state and removes the persisted key', async () => {
    apiHandler = async (path) =>
      path === '/auth/login' ? { token: 'tok-2', user } : { user, vehicle };
    const store = createAuthStore(memoryBackend);

    await store.getState().login('0812', 'pw');
    expect(memory.has(AUTH_KEY)).toBe(true);

    await store.getState().logout();

    expect(store.getState().token).toBeNull();
    expect(store.getState().user).toBeNull();
    expect(store.getState().vehicle).toBeNull();
    expect(memory.has(AUTH_KEY)).toBe(false);
  });

  it('hydrate restores persisted token and user from the injected backend', async () => {
    memory.set(
      AUTH_KEY,
      JSON.stringify({ state: { token: 'tok-3', user, vehicle: null }, version: 0 }),
    );
    const store = createAuthStore(memoryBackend);

    expect(store.getState().hydrated).toBe(false);
    await store.getState().hydrate();

    expect(store.getState().hydrated).toBe(true);
    expect(store.getState().token).toBe('tok-3');
    expect(store.getState().user).toEqual(user);
  });

  it('hydrate with empty storage only marks hydrated', async () => {
    const store = createAuthStore(memoryBackend);

    await store.getState().hydrate();

    expect(store.getState().hydrated).toBe(true);
    expect(store.getState().token).toBeNull();
  });

  it('refreshMe merges the fetched vehicle, keeps omitted fields, and leaves user alone', async () => {
    const store = createAuthStore(memoryBackend);
    store.setState({ token: 'tok-4', user, vehicle: { ...vehicle, active: true } });
    apiHandler = async (path) => {
      if (path !== '/me') throw new Error(`unexpected path ${path}`);
      return {
        user: { ...user, name: 'Nama Server' },
        vehicle: {
          id: 'v1',
          plateNumber: 'B 9999 ZZ',
          brand: 'Honda',
          year: 2021,
          chassisNumber: 'CH-2',
          vehicleType: 'SUV',
          transmission: 'matic',
          notes: 'baru',
          initialKm: 5000,
          driverId: 'u1',
        },
      };
    };

    await store.getState().refreshMe();

    // active tidak dikirim /me: nilai lama dipertahankan.
    expect(store.getState().vehicle).toEqual({
      ...vehicle,
      active: true,
      plateNumber: 'B 9999 ZZ',
      brand: 'Honda',
      year: 2021,
      chassisNumber: 'CH-2',
      vehicleType: 'SUV',
      transmission: 'matic',
      notes: 'baru',
      initialKm: 5000,
    });
    expect(store.getState().user).toEqual(user);

    // Offline: data lokal tidak berubah.
    apiHandler = async () => {
      throw new MockApiError('NETWORK_ERROR', 0);
    };
    await store.getState().refreshMe();
    expect(store.getState().vehicle?.initialKm).toBe(5000);
  });

  it('refreshMe clears the vehicle when /me returns vehicle null (deactivated)', async () => {
    const store = createAuthStore(memoryBackend);
    store.setState({ token: 'tok-5', user, vehicle });
    apiHandler = async (path) => {
      if (path !== '/me') throw new Error(`unexpected path ${path}`);
      return { user, vehicle: null };
    };

    await store.getState().refreshMe();

    expect(store.getState().vehicle).toBeNull();
    expect(store.getState().user).toEqual(user);
  });
});
