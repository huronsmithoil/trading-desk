import { useCallback, useEffect, useState } from "react";

export interface PaperRecord {
  id: string;
  symbol: string;
  name: string;
  category: string;
  side: "LONG" | "SHORT";
  quantity: number;
  entry_price: number;
  unit: string;
  registered_at: string;
}

const STORAGE_KEY = "hso_paper_positions";
const PAPERS_EVENT = "hso:papers-updated";

function readPapersFromStorage(): PaperRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (p): p is PaperRecord =>
        Boolean(p) &&
        typeof p.id === "string" &&
        typeof p.symbol === "string" &&
        Number.isFinite(Number(p.quantity)) &&
        Number.isFinite(Number(p.entry_price))
    );
  } catch {
    return [];
  }
}

export function usePapersRegistry() {
  const [papers, setPapers] = useState<PaperRecord[]>(() => readPapersFromStorage());

  useEffect(() => {
    const sync = () => setPapers(readPapersFromStorage());
    window.addEventListener("storage", sync);
    window.addEventListener(PAPERS_EVENT, sync);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener(PAPERS_EVENT, sync);
    };
  }, []);

  const persist = useCallback((next: PaperRecord[]) => {
    setPapers(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
    window.dispatchEvent(new Event(PAPERS_EVENT));
  }, []);

  const addPaper = useCallback(
    (input: Omit<PaperRecord, "id" | "registered_at">) => {
      const uid =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID().slice(0, 8)
          : String(Date.now());
      const id = `pap_${Date.now().toString(36)}_${uid}`;
      const rec: PaperRecord = {
        ...input,
        id,
        registered_at: new Date().toISOString(),
      };
      persist([rec, ...readPapersFromStorage()]);
      return rec;
    },
    [persist]
  );

  const removePaper = useCallback(
    (id: string) => {
      persist(readPapersFromStorage().filter((p) => p.id !== id));
    },
    [persist]
  );

  const clearPapers = useCallback(() => {
    persist([]);
  }, [persist]);

  return { papers, addPaper, removePaper, clearPapers };
}
