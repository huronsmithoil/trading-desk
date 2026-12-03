import { useCallback, useEffect, useState } from "react";

const STORAGE_KEY = "hso_market_favorites";
const FEATURED_KEY = "hso_summary_featured";
const FAVORITES_EVENT = "hso:favorites-updated";
const MAX_FEATURED = 6;

function readStorageArray(key: string): string[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((v): v is string => typeof v === "string" && v.trim().length > 0);
    }
    return [];
  } catch {
    return [];
  }
}

export function useMarketFavorites() {
  const [favorites, setFavorites] = useState<string[]>(() => readStorageArray(STORAGE_KEY));
  const [featured, setFeatured] = useState<string[]>(() => readStorageArray(FEATURED_KEY));

  useEffect(() => {
    const sync = () => {
      setFavorites(readStorageArray(STORAGE_KEY));
      setFeatured(readStorageArray(FEATURED_KEY));
    };
    window.addEventListener("storage", sync);
    window.addEventListener(FAVORITES_EVENT, sync);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener(FAVORITES_EVENT, sync);
    };
  }, []);

  const isFavorite = useCallback(
    (symbol: string) => favorites.includes(symbol.toUpperCase()),
    [favorites]
  );

  const toggleFavorite = useCallback((symbol: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const upper = symbol.toUpperCase();
    setFavorites((prev) => {
      const next = prev.includes(upper) ? prev.filter((s) => s !== upper) : [upper, ...prev];
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors cleanly
      }
      window.dispatchEvent(new Event(FAVORITES_EVENT));
      return next;
    });
  }, []);

  const saveFeatured = useCallback((symbols: string[]) => {
    const clean = Array.from(new Set(symbols.map((s) => s.toUpperCase()))).slice(0, MAX_FEATURED);
    setFeatured(clean);
    try {
      localStorage.setItem(FEATURED_KEY, JSON.stringify(clean));
    } catch {
      // Ignore storage quota errors cleanly
    }
    window.dispatchEvent(new Event(FAVORITES_EVENT));
  }, []);

  return {
    favorites,
    featured,
    isFavorite,
    toggleFavorite,
    saveFeatured,
    MAX_FEATURED,
  };
}
