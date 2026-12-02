import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { authApi, AuthUser } from "../services/authApi";
import { tokenProvider } from "../services/tokenProvider";

interface AuthContextValue {
  user: AuthUser | null;
  isAuthenticated: boolean;
  loading: boolean;
  setSession: (accessToken: string, refreshToken?: string | null, user?: AuthUser | null, persist?: boolean) => void;
  refreshProfile: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(() => tokenProvider.getUser<AuthUser>());
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    const hasCookie = typeof document !== "undefined" && document.cookie.includes("hso_logged_in=1");
    return Boolean(tokenProvider.getAccess() || hasCookie);
  });
  const [loading, setLoading] = useState<boolean>(true);

  const setSession = useCallback(
    (accessToken: string, refreshToken?: string | null, nextUser?: AuthUser | null, persist = true) => {
      tokenProvider.setAccess(accessToken, persist);
      if (refreshToken) tokenProvider.setRefresh(refreshToken, persist);
      if (nextUser) {
        tokenProvider.setUser(nextUser, persist);
        setUser(nextUser);
      }
      setIsAuthenticated(true);
    },
    []
  );

  const refreshProfile = useCallback(async () => {
    try {
      const profile = await authApi.getProfile();
      tokenProvider.setUser(profile);
      setUser(profile);
      setIsAuthenticated(true);
    } catch {
      // Handled by interceptor/session-check
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await authApi.logout(tokenProvider.getRefresh());
    } catch {
      // Always clear local state even if network fails
    } finally {
      tokenProvider.clear();
      setUser(null);
      setIsAuthenticated(false);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const res = await authApi.sessionCheck();
        if (!mounted) return;
        if (res.authenticated && res.user) {
          tokenProvider.setUser(res.user);
          setUser(res.user);
          setIsAuthenticated(true);
        } else {
          tokenProvider.clear();
          setUser(null);
          setIsAuthenticated(false);
        }
      } catch {
        if (!mounted) return;
        setIsAuthenticated(Boolean(tokenProvider.getAccess()));
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!isAuthenticated) return;
    const timer = window.setInterval(() => {
      authApi.ping(tokenProvider.getRefresh()).catch(() => undefined);
    }, 30000);
    return () => window.clearInterval(timer);
  }, [isAuthenticated]);

  return (
    <AuthContext.Provider value={{ user, isAuthenticated, loading, setSession, refreshProfile, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
