/**
 * Dual-storage token provider (sessionStorage + localStorage) so switching
 * externally to WhatsApp or Phone apps never drops the active session.
 */
const ACCESS_KEY = "hso_access_token";
const REFRESH_KEY = "hso_refresh_token";
const USER_KEY = "hso_user";

export const tokenProvider = {
  getAccess(): string | null {
    try {
      return sessionStorage.getItem(ACCESS_KEY) || localStorage.getItem(ACCESS_KEY);
    } catch {
      return null;
    }
  },

  setAccess(token: string, persist = true): void {
    try {
      sessionStorage.setItem(ACCESS_KEY, token);
      if (persist) localStorage.setItem(ACCESS_KEY, token);
    } catch {
      // Ignore storage errors
    }
  },

  getRefresh(): string | null {
    try {
      return sessionStorage.getItem(REFRESH_KEY) || localStorage.getItem(REFRESH_KEY);
    } catch {
      return null;
    }
  },

  setRefresh(token: string, persist = true): void {
    try {
      sessionStorage.setItem(REFRESH_KEY, token);
      if (persist) localStorage.setItem(REFRESH_KEY, token);
    } catch {
      // Ignore storage errors
    }
  },

  getUser<T = Record<string, unknown>>(): T | null {
    try {
      const raw = sessionStorage.getItem(USER_KEY) || localStorage.getItem(USER_KEY);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  },

  setUser(user: unknown, persist = true): void {
    try {
      const raw = JSON.stringify(user);
      sessionStorage.setItem(USER_KEY, raw);
      if (persist) localStorage.setItem(USER_KEY, raw);
    } catch {
      // Ignore storage errors
    }
  },

  clear(): void {
    try {
      [ACCESS_KEY, REFRESH_KEY, USER_KEY].forEach((k) => {
        sessionStorage.removeItem(k);
        localStorage.removeItem(k);
      });
    } catch {
      // Ignore storage errors
    }
  },
};
