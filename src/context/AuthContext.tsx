import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react';
import type { AuthUser, DemoAccount } from '../types';
import { apiRequest, setAuthToken } from '../lib/api';

interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  ready: boolean;
  error: string | null;
  perspectives: DemoAccount[];
  switching: boolean;
  switchPerspective: (userId: string) => Promise<AuthUser>;
  retryBootstrap: () => Promise<AuthUser | null>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function fetchSessionFromServer(): Promise<{
  accounts: DemoAccount[];
  token: string;
  user: AuthUser;
}> {
  // Primary fast path: single-hop bootstrap
  try {
    const res = await apiRequest<{
      enabled: boolean;
      accounts: DemoAccount[];
      token: string | null;
      user: AuthUser | null;
    }>('/api/auth/bootstrap');
    if (res && res.token && res.user) {
      return {
        accounts: Array.isArray(res.accounts) ? res.accounts : [],
        token: res.token,
        user: res.user,
      };
    }
  } catch {
    // Fall through to two-step fallback endpoint
  }

  // Fallback path: demo-accounts + demo-login
  const listRes = await apiRequest<{ enabled: boolean; accounts: DemoAccount[] }>(
    '/api/auth/demo-accounts'
  );
  const accounts = Array.isArray(listRes.accounts) ? listRes.accounts : [];
  const defaultAccount = accounts.find((a) => a.role === 'admin') || accounts[0];
  if (!defaultAccount) {
    throw new Error('No workspace accounts available on server.');
  }
  const sessionRes = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/demo-login', {
    method: 'POST',
    body: { userId: defaultAccount.id },
  });
  if (!sessionRes.token || !sessionRes.user) {
    throw new Error('Failed to initialize workspace session.');
  }
  return { accounts, token: sessionRes.token, user: sessionRes.user };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  // Security: Keep session bearer tokens strictly in React memory (never localStorage/sessionStorage).
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [perspectives, setPerspectives] = useState<DemoAccount[]>([]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [switching, setSwitching] = useState(false);
  const bootstrapPromiseRef = useRef<Promise<AuthUser | null> | null>(null);

  const applySession = useCallback((nextToken: string, nextUser: AuthUser) => {
    setAuthToken(nextToken);
    setToken(nextToken);
    setUser(nextUser);
    setError(null);
  }, []);

  const retryBootstrap = useCallback(async (): Promise<AuthUser | null> => {
    if (bootstrapPromiseRef.current) {
      return bootstrapPromiseRef.current;
    }

    const promise = (async () => {
      setError(null);
      setReady(false);
      const delays = [0, 350, 900];
      let lastErr: unknown = null;

      for (let i = 0; i < delays.length; i++) {
        if (delays[i] > 0) {
          await new Promise((r) => setTimeout(r, delays[i]));
        }
        try {
          const data = await fetchSessionFromServer();
          setPerspectives(data.accounts);
          applySession(data.token, data.user);
          setReady(true);
          return data.user;
        } catch (err) {
          lastErr = err;
        }
      }

      setError(
        lastErr instanceof Error
          ? lastErr.message
          : 'Could not connect to the CoordiAI workspace server.'
      );
      setReady(true);
      return null;
    })().finally(() => {
      bootstrapPromiseRef.current = null;
    });

    bootstrapPromiseRef.current = promise;
    return promise;
  }, [applySession]);

  const switchPerspective = useCallback(
    async (userId: string) => {
      // Zero-latency short-circuit if already active in this perspective
      if (user && token && user.id === userId) {
        return user;
      }
      setSwitching(true);
      setError(null);
      try {
        const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/demo-login', {
          method: 'POST',
          body: { userId },
        });
        if (!res.token || !res.user) {
          throw new Error('Invalid perspective session response.');
        }
        applySession(res.token, res.user);
        setReady(true);
        if (perspectives.length === 0) {
          apiRequest<{ accounts: DemoAccount[] }>('/api/auth/demo-accounts')
            .then((list) => setPerspectives(list.accounts || []))
            .catch(() => {});
        }
        return res.user;
      } catch (err) {
        // Fallback to full bootstrap if direct switch failed
        const fallbackUser = await retryBootstrap();
        if (fallbackUser) return fallbackUser;
        throw err;
      } finally {
        setSwitching(false);
      }
    },
    [applySession, perspectives.length, retryBootstrap, token, user]
  );

  useEffect(() => {
    void retryBootstrap();
  }, [retryBootstrap]);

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
        error,
        perspectives,
        switching,
        switchPerspective,
        retryBootstrap,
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
