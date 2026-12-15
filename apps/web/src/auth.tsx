// AuthProvider: token + user di localStorage (catat-bbm-web-token/user).
// Web dashboard untuk superadmin dan observer (read-only) — driver ditolak
// tanpa menyimpan token.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ApiError, apiFetch, clearSession, TOKEN_KEY, USER_KEY } from './api';

export type AuthUser = {
  id: string;
  name: string;
  username: string;
  role: string;
  // Scope observer; kosong untuk role lain.
  branches?: string[];
  allBranches?: boolean;
};

type LoginResponse = { token: string; user: AuthUser };

type AuthContextValue = {
  token: string | null;
  user: AuthUser | null;
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

function readStoredUser(): AuthUser | null {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY));
  const [user, setUser] = useState(readStoredUser);

  const login = useCallback(async (username: string, password: string) => {
    const session = await apiFetch<LoginResponse>('/auth/login', {
      method: 'POST',
      body: { username: username.trim(), password },
    });
    // Driver boleh login di endpoint, tapi dashboard web hanya superadmin/observer.
    if (session.user.role !== 'superadmin' && session.user.role !== 'observer') {
      throw new ApiError('FORBIDDEN_ROLE', 403);
    }
    localStorage.setItem(TOKEN_KEY, session.token);
    localStorage.setItem(USER_KEY, JSON.stringify(session.user));
    setToken(session.token);
    setUser(session.user);
  }, []);

  const logout = useCallback(() => {
    clearSession();
    setToken(null);
    setUser(null);
  }, []);

  // Segarkan scope cabang dari /me saat dashboard dibuka: perubahan dari
  // superadmin langsung berlaku tanpa login ulang.
  useEffect(() => {
    if (!token) return;
    let active = true;
    void apiFetch<{ user: AuthUser }>('/me')
      .then((me) => {
        if (!active) return;
        localStorage.setItem(USER_KEY, JSON.stringify(me.user));
        setUser(me.user);
      })
      .catch(() => {
        // Offline: data tersimpan tetap dipakai; 401 sudah menangani sesi.
      });
    return () => {
      active = false;
    };
  }, [token]);

  const value = useMemo(() => ({ token, user, login, logout }), [token, user, login, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth harus dipakai di dalam AuthProvider');
  return ctx;
}
