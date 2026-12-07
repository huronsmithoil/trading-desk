import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useAuth } from "./AuthContext";
import {
  BackendNotification,
  deleteNotification,
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "../services/notificationsApi";

export interface NotificationItem {
  id: string | number;
  backendId?: number;
  title: string;
  message: string;
  category: string;
  openUrl?: string | null;
  read: boolean;
  createdAt: string;
  isLocal?: boolean;
}

interface NotificationsContextType {
  items: NotificationItem[];
  unreadCount: number;
  hasUnread: boolean;
  loading: boolean;
  refresh: () => Promise<void>;
  addLocal: (opts: { title: string; message: string; category?: string; openUrl?: string }) => void;
  markRead: (id: string | number) => void;
  remove: (id: string | number) => void;
  markAllRead: () => void;
}

const NotificationsContext = createContext<NotificationsContextType | undefined>(undefined);

function mapBackendItem(n: BackendNotification): NotificationItem {
  return {
    id: `backend-${n.id}`,
    backendId: n.id,
    title: n.title,
    message: n.message,
    category: n.category || "SYSTEM",
    openUrl: n.open_url || null,
    read: Boolean(n.is_read),
    createdAt: n.created_at,
    isLocal: false,
  };
}

export const NotificationsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const storageKey = user?.email ? `hso_notifs:${user.email}` : "hso_notifs:guest";

  const [items, setItems] = useState<NotificationItem[]>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      return raw ? (JSON.parse(raw) as NotificationItem[]) : [];
    } catch {
      return [];
    }
  });
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      setItems(raw ? (JSON.parse(raw) as NotificationItem[]) : []);
    } catch {
      setItems([]);
    }
  }, [storageKey]);

  const refresh = useCallback(async () => {
    if (!user?.email) {
      setItems([]);
      return;
    }
    setLoading(true);
    try {
      const rows = await fetchNotifications(40, false);
      const mapped = rows.map(mapBackendItem);
      setItems((prev) => {
        const localOnly = prev.filter((p) => p.isLocal);
        return [...mapped, ...localOnly].slice(0, 50);
      });
    } catch {
      // Resilient no-op while session stabilizes
    } finally {
      setLoading(false);
    }
  }, [user?.email]);

  useEffect(() => {
    if (!user?.email) return;
    refresh();
    const timer = window.setInterval(refresh, 45000);
    return () => window.clearInterval(timer);
  }, [user?.email, refresh]);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(items));
    } catch {
      // Ignore quota issues
    }
  }, [items, storageKey]);

  const addLocal = useCallback(
    (opts: { title: string; message: string; category?: string; openUrl?: string }) => {
      const next: NotificationItem = {
        id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: opts.title,
        message: opts.message,
        category: (opts.category || "SYSTEM").toUpperCase(),
        openUrl: opts.openUrl || null,
        read: false,
        createdAt: new Date().toISOString(),
        isLocal: true,
      };
      setItems((prev) => [next, ...prev].slice(0, 50));
    },
    []
  );

  const markRead = useCallback(
    (id: string | number) => {
      setItems((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
      if (typeof id === "string" && id.startsWith("backend-") && user?.email) {
        const numId = Number(id.replace("backend-", ""));
        if (Number.isFinite(numId)) {
          markNotificationRead(numId).catch(() => undefined);
        }
      }
    },
    [user?.email]
  );

  const remove = useCallback(
    (id: string | number) => {
      setItems((prev) => prev.filter((n) => n.id !== id));
      if (typeof id === "string" && id.startsWith("backend-") && user?.email) {
        const numId = Number(id.replace("backend-", ""));
        if (Number.isFinite(numId)) {
          deleteNotification(numId).catch(() => undefined);
        }
      }
    },
    [user?.email]
  );

  const markAllRead = useCallback(() => {
    setItems((prev) => prev.map((n) => ({ ...n, read: true })));
    if (user?.email) {
      markAllNotificationsRead().catch(() => undefined);
    }
  }, [user?.email]);

  const unreadCount = useMemo(() => items.filter((n) => !n.read).length, [items]);
  const hasUnread = unreadCount > 0;

  const value = useMemo(
    () => ({
      items,
      unreadCount,
      hasUnread,
      loading,
      refresh,
      addLocal,
      markRead,
      remove,
      markAllRead,
    }),
    [items, unreadCount, hasUnread, loading, refresh, addLocal, markRead, remove, markAllRead]
  );

  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>;
};

export function useNotifications(): NotificationsContextType {
  const ctx = useContext(NotificationsContext);
  if (!ctx) throw new Error("useNotifications must be used inside NotificationsProvider");
  return ctx;
}
