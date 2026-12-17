// Hook fetch sederhana untuk satu request GET: loading, error, refetch.
// fetcher dibaca lewat ref agar selalu memakai versi render terbaru
// tanpa menjadikannya dependency effect.
import { useCallback, useEffect, useRef, useState } from 'react';

export type UseApiResult<T> = {
  data: T | null;
  error: Error | null;
  loading: boolean;
  refetch: () => void;
};

export function useApi<T>(
  fetcher: () => Promise<T>,
  deps: unknown[],
  options: { pollMs?: number } = {},
): UseApiResult<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetcherRef
      .current()
      .then((result) => {
        if (!cancelled) setData(result);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err : new Error(String(err)));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [...deps, tick]);

  useEffect(() => {
    // Kembali ke tab = data terbaru dimuat ulang tanpa reload halaman.
    const onVisible = () => {
      if (!document.hidden) setTick((t) => t + 1);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  useEffect(() => {
    // Polling opsional: data tampil sendiri tanpa reload tab. Berhenti saat
    // tab tersembunyi supaya tidak membebani server.
    if (!options.pollMs) return;
    const timer = setInterval(() => {
      if (!document.hidden) setTick((t) => t + 1);
    }, options.pollMs);
    return () => clearInterval(timer);
  }, [options.pollMs]);

  const refetch = useCallback(() => setTick((t) => t + 1), []);
  return { data, error, loading, refetch };
}
