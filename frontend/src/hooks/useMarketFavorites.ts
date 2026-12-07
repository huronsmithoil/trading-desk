import React, { useCallback, useEffect, useSyncExternalStore } from "react";
import { httpClient } from "../services/httpClient";
import { tokenProvider } from "../services/tokenProvider";

const STORAGE_KEY = "hso_market_favorites";
const FEATURED_KEY = "hso_summary_featured";
const MAX_FEATURED = 6;

let hydratedForToken: string | null = null;
let hydratingPromise: Promise<void> | null = null;
let saveDebounceTimer: number | null = null;

function normalizeSymbolList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const upper = item.trim().toUpperCase();
    if (!upper || seen.has(upper)) continue;
    seen.add(upper);
    out.push(upper);
  }
  return out;
}

function readStorageArray(key: string): string[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    return normalizeSymbolList(JSON.parse(raw));
  } catch {
    return [];
  }
}

function writeStorageArray(key: string, items: string[]) {
  try {
    localStorage.setItem(key, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

let favoritesSnapshot: string[] = readStorageArray(STORAGE_KEY);
let featuredSnapshot: string[] = readStorageArray(FEATURED_KEY);
const listeners = new Set<() => void>();

function emitStoreChange() {
  listeners.forEach((listener) => listener());
}

function setFavoritesStore(nextRaw: string[]) {
  const next = normalizeSymbolList(nextRaw);
  favoritesSnapshot = next;
  writeStorageArray(STORAGE_KEY, next);
  emitStoreChange();
}

function setFeaturedStore(nextRaw: string[]) {
  const next = normalizeSymbolList(nextRaw).slice(0, MAX_FEATURED);
  featuredSnapshot = next;
  writeStorageArray(FEATURED_KEY, next);
  emitStoreChange();
}

function subscribeStore(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (ev: StorageEvent) => {
    if (ev.key === STORAGE_KEY) {
      favoritesSnapshot = readStorageArray(STORAGE_KEY);
      emitStoreChange();
    } else if (ev.key === FEATURED_KEY) {
      featuredSnapshot = readStorageArray(FEATURED_KEY);
      emitStoreChange();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function getFavoritesSnapshot(): string[] {
  return favoritesSnapshot;
}

function getFeaturedSnapshot(): string[] {
  return featuredSnapshot;
}

function scheduleRemoteFavoritesSync(items: string[]) {
  if (!tokenProvider.getAccess()) return;
  if (saveDebounceTimer !== null) {
    window.clearTimeout(saveDebounceTimer);
  }
  saveDebounceTimer = window.setTimeout(() => {
    saveDebounceTimer = null;
    httpClient.put("/preferences/market-favorites", { items }).catch(() => undefined);
  }, 300);
}

async function hydrateFavoritesFromBackend(): Promise<void> {
  const token = tokenProvider.getAccess();
  if (!token) {
    hydratedForToken = null;
    return;
  }
  if (hydratedForToken === token) return;
  if (hydratingPromise) return hydratingPromise;

  hydratingPromise = (async () => {
    try {
      const res = await httpClient.get<{ items?: string[] }>("/preferences/market-favorites");
      const remoteItems = normalizeSymbolList(res.data?.items);
      const localItems = readStorageArray(STORAGE_KEY);
      hydratedForToken = token;

      if (remoteItems.length > 0) {
        const merged = normalizeSymbolList([...remoteItems, ...localItems]);
        setFavoritesStore(merged);
        if (merged.length !== remoteItems.length) {
          scheduleRemoteFavoritesSync(merged);
        }
      } else if (localItems.length > 0) {
        scheduleRemoteFavoritesSync(localItems);
      }
    } catch {
      // Non-blocking fallback to localStorage when offline or unauthenticated
    } finally {
      hydratingPromise = null;
    }
  })();

  return hydratingPromise;
}

export function useMarketFavorites() {
  const favorites = useSyncExternalStore(subscribeStore, getFavoritesSnapshot, getFavoritesSnapshot);
  const featured = useSyncExternalStore(subscribeStore, getFeaturedSnapshot, getFeaturedSnapshot);

  useEffect(() => {
    hydrateFavoritesFromBackend().catch(() => undefined);
  }, []);

  const isFavorite = useCallback(
    (symbol: string) => favorites.includes(symbol.trim().toUpperCase()),
    [favorites]
  );

  // Pure imperative action outside any React state updater (immune to React 19 StrictMode double-invoke)
  const toggleFavorite = useCallback((symbol: string, e?: React.SyntheticEvent) => {
    if (e) {
      e.stopPropagation();
      e.preventDefault();
    }
    const upper = symbol.trim().toUpperCase();
    if (!upper) return;
    const prev = getFavoritesSnapshot();
    const next = prev.includes(upper) ? prev.filter((s) => s !== upper) : [upper, ...prev];
    setFavoritesStore(next);
    scheduleRemoteFavoritesSync(next);
  }, []);

  const sortByFavorites = useCallback(
    <T extends { symbol: string }>(items: T[]): T[] => {
      if (!favorites.length || items.length <= 1) return items;
      const rank = new Map<string, number>();
      favorites.forEach((sym, idx) => rank.set(sym, idx));
      return [...items].sort((a, b) => {
        const ra = rank.get(a.symbol.toUpperCase());
        const rb = rank.get(b.symbol.toUpperCase());
        if (ra !== undefined && rb !== undefined) return ra - rb;
        if (ra !== undefined) return -1;
        if (rb !== undefined) return 1;
        return 0;
      });
    },
    [favorites]
  );

  const saveFeatured = useCallback((symbols: string[]) => {
    setFeaturedStore(symbols);
  }, []);

  return {
    favorites,
    featured,
    isFavorite,
    toggleFavorite,
    sortByFavorites,
    saveFeatured,
    MAX_FEATURED,
  };
}
