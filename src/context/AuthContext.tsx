import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import type { AuthUser, DemoAccount } from '../types';
import { apiRequest, setAuthToken } from '../lib/api';

interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  ready: boolean;
  perspectives: DemoAccount[];
  switching: boolean;
  switchPerspective: (userId: string) => Promise<AuthUser>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  // Security: Keep session bearer tokens strictly in React memory (never localStorage/sessionStorage).
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [perspectives, setPerspectives] = useState<DemoAccount[]>([]);
  const [ready, setReady] = useState(false);
  const [switching, setSwitching] = useState(false);

  const applySession = useCallback((nextToken: string, nextUser: AuthUser) => {
    setAuthToken(nextToken);
    setToken(nextToken);
    setUser(nextUser);
  }, []);

  const switchPerspective = useCallback(
    async (userId: string) => {
      setSwitching(true);
      try {
        const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/demo-login', {
          method: 'POST',
          body: { userId },
        });
        applySession(res.token, res.user);
        return res.user;
      } finally {
        setSwitching(false);
      }
    },
    [applySession]
  );

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const listRes = await apiRequest<{ enabled: boolean; accounts: DemoAccount[] }>(
          '/api/auth/demo-accounts'
        );
        const accounts = listRes.accounts || [];
        if (active) setPerspectives(accounts);

        const defaultAdmin = accounts.find((a) => a.role === 'admin') || accounts[0];
        if (defaultAdmin) {
          const sessionRes = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/demo-login', {
            method: 'POST',
            body: { userId: defaultAdmin.id },
          });
          if (active) {
            applySession(sessionRes.token, sessionRes.user);
          }
        }
      } catch {
        // Keep app usable even if initial bootstrap retries
      } finally {
        if (active) setReady(true);
      }
    })();

    return () => {
      active = false;
    };
  }, [applySession]);

  const refreshUser = useCallback(async () => {
    if (!token) return;
    const res = await apiRequest<{ user: AuthUser }>('/api/auth/me', { token });
    setUser(res.user);
  }, [token]);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        ready,
        perspectives,
        switching,
        switchPerspective,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
