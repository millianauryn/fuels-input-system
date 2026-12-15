/// <reference types="bun-types" />
import { beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test';

mock.module('expo-secure-store', () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => {},
  deleteItemAsync: async () => {},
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

let mod: typeof import('./serverConfig');
let defaultUrl: string;

beforeAll(async () => {
  mod = await import('./serverConfig');
  defaultUrl = (await import('../config')).API_URL.replace(/\/+$/, '');
});

beforeEach(() => memory.clear());

describe('normalizeServerUrl', () => {
  it('trims spaces and trailing slashes', () => {
    expect(mod.normalizeServerUrl('  https://abc.trycloudflare.com/  ')).toBe(
      'https://abc.trycloudflare.com',
    );
  });

  it('rejects empty, non-http and malformed values', () => {
    for (const bad of ['', '   ', 'ftp://x', 'abc', 'http://']) {
      expect(mod.normalizeServerUrl(bad)).toBeNull();
    }
  });
});

describe('server config store', () => {
  it('saves the normalized server and falls back to the default after reset', async () => {
    const store = mod.createServerConfigStore(memoryBackend);
    expect(mod.resolveApiBaseUrl(store.getState().baseUrl)).toBe(defaultUrl);

    store.getState().setBaseUrl('https://abc.trycloudflare.com/');
    expect(store.getState().baseUrl).toBe('https://abc.trycloudflare.com');
    expect(memory.get(mod.SERVER_STORAGE_KEY)).toContain('trycloudflare');

    await store.getState().reset();
    expect(store.getState().baseUrl).toBeNull();
    expect(memory.has(mod.SERVER_STORAGE_KEY)).toBe(false);
  });

  it('hydrates a saved server URL', async () => {
    memory.set(
      mod.SERVER_STORAGE_KEY,
      JSON.stringify({ state: { baseUrl: 'https://saved.trycloudflare.com' }, version: 0 }),
    );
    const store = mod.createServerConfigStore(memoryBackend);
    await store.getState().hydrate();
    expect(store.getState().baseUrl).toBe('https://saved.trycloudflare.com');
    expect(store.getState().hydrated).toBe(true);
  });

  it('throws on an invalid URL and keeps the old value', () => {
    const store = mod.createServerConfigStore(memoryBackend);
    store.getState().setBaseUrl('https://ok.trycloudflare.com');
    expect(() => store.getState().setBaseUrl('not a url')).toThrow('INVALID_SERVER_URL');
    expect(store.getState().baseUrl).toBe('https://ok.trycloudflare.com');
  });

  it('ignores a stored URL when the trial flag is off', () => {
    const stored = 'https://abc.trycloudflare.com';
    // Build produksi tidak boleh mewarisi URL tunnel dari build trial.
    expect(mod.resolveApiBaseUrl(stored, false)).toBe(defaultUrl);
    expect(mod.resolveApiBaseUrl(stored, true)).toBe(stored);
  });
});
