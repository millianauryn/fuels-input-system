// Kesehatan koneksi mobile ↔ server tanpa mengirim data: ping ringan
// GET /config (publik) tiap 30 detik saat app aktif, plus status NetInfo.
// Offline (radio mati) dibedakan dari server tak terjangkau (URL/serve salah).
import NetInfo from '@react-native-community/netinfo';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { apiFetch } from '../api/client';
import type { ServerHealthStatus } from '../lib/display';

const POLL_MS = 30_000;

export type ServerHealth = {
  status: ServerHealthStatus;
  latencyMs: number | null;
  check: () => void;
};

export function useServerHealth(pollMs = POLL_MS): ServerHealth {
  const [status, setStatus] = useState<ServerHealthStatus>('checking');
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const inFlight = useRef(false);

  const check = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      const net = await NetInfo.fetch();
      if (!net.isConnected) {
        setStatus('offline');
        setLatencyMs(null);
        return;
      }
      const startedAt = Date.now();
      try {
        await apiFetch<unknown>('/config');
        setLatencyMs(Date.now() - startedAt);
        setStatus('online');
      } catch {
        // Timeout/DNS/HTTP gagal: server tidak bisa dipakai walau ada internet.
        setLatencyMs(null);
        setStatus('unreachable');
      }
    } finally {
      inFlight.current = false;
    }
  }, []);

  useEffect(() => {
    void check();
    const timer = setInterval(() => {
      void check();
    }, pollMs);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void check();
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [check, pollMs]);

  return { status, latencyMs, check: () => void check() };
}
