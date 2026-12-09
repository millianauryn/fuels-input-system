// Adapter storage untuk zustand persist: key-value SecureStore.
// Backend bisa diganti (test memakai in-memory) tanpa memuat native module.
import * as SecureStore from 'expo-secure-store';

export type StorageBackend = {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
};

export const secureStoreBackend: StorageBackend = {
  getItem: (key) => SecureStore.getItemAsync(key),
  setItem: (key, value) => SecureStore.setItemAsync(key, value),
  removeItem: (key) => SecureStore.deleteItemAsync(key),
};
