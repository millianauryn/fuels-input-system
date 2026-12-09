// QueryClient global: retry hanya untuk error jaringan / 5xx.
import { QueryClient } from '@tanstack/react-query';
import { ApiError } from './client';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (failureCount, error) => {
        if (failureCount >= 2) return false;
        if (!(error instanceof ApiError)) return true;
        return error.code === 'NETWORK_ERROR' || error.status >= 500;
      },
      retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 10_000),
      staleTime: 30_000,
    },
    mutations: { retry: 0 },
  },
});

export const qk = {
  me: ['me'] as const,
};
