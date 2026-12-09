import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ExternalLink, Newspaper, RefreshCw, Search, ShieldCheck, X } from "lucide-react";
import { NewsItem, NewsResponse, fetchMarketNews } from "../../services/marketApi";
import { useTheme } from "../../context/ThemeContext";
import { useLanguage } from "../../context/LanguageContext";

const NewsPanel: React.FC = () => {
  const { darkMode } = useTheme();
  const { lang } = useLanguage();
  const isEn = lang === "en";
  const [data, setData] = useState<NewsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [search, setSearch] = useState("");
  const [activeArticle, setActiveArticle] = useState<NewsItem | null>(null);

  const loadNews = async (cat: string, query: string) => {
    setLoading(true);
    try {
      const resp = await fetchMarketNews({
        limit: 40,
        category: cat,
        search: query,
      });
      setData(resp);
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      loadNews(selectedCategory, search);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [selectedCategory, search]);

  const categories = ["All", ...(data?.categories || [])];
  const status = data?.source_status || "SOURCE_UNAVAILABLE";

  return (
    <div className="flex flex-col gap-5">
      {/* Header Controls */}
      <div
        className={`p-5 rounded-2xl border shadow-[0_4px_20px_rgba(0,0,0,0.04)] flex flex-col gap-4 ${
          darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-[#EAECEF]"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-red-500/10 text-red-600 dark:text-red-400 flex items-center justify-center">
              <Newspaper className="w-5 h-5" />
            </div>
            <div>
              <h2 className={`text-lg font-bold ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
                {isEn ? "Energy & Commodity News" : "Noticias de Energía & Commodities"}
              </h2>
              <p className={`text-xs ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                {isEn
                  ? `FuelTrack live intelligence feed • ${data?.total ?? 0} articles • Cache ${data?.cache_status || "—"}`
                  : `Feed informativo FuelTrack en vivo • ${data?.total ?? 0} artículos • Caché ${data?.cache_status || "—"}`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span
              className={`text-[11px] font-bold px-2.5 py-1 rounded-full ${
                status === "LIVE"
                  ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                  : status === "STALE"
                  ? "bg-amber-500/15 text-amber-600 dark:text-amber-300"
                  : "bg-red-500/15 text-red-600 dark:text-red-400"
              }`}
            >
              {status}
            </span>
            <button
              type="button"
              onClick={() => loadNews(selectedCategory, search)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                darkMode
                  ? "border-gray-600 text-gray-200 hover:bg-gray-700"
                  : "border-[#EAECEF] text-[#0D1D3A] hover:bg-slate-50"
              }`}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              <span>{isEn ? "Refresh" : "Actualizar"}</span>
            </button>
          </div>
        </div>

        {/* Filter Chips & Search */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {categories.map((cat) => {
              const active = selectedCategory === cat;
              const catLabel = cat === "All" ? (isEn ? "All" : "Todas") : cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`relative px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? "text-white"
                      : darkMode
                      ? "bg-gray-700 text-gray-300 hover:bg-gray-600"
                      : "bg-gray-100 text-[#646E82] hover:bg-gray-200"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="news-cat-pill"
                      transition={{ type: "spring", stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-lg bg-red-600"
                    />
                  )}
                  <span className="relative z-10">{catLabel}</span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full md:w-72">
            <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isEn ? "Search headlines, publisher..." : "Buscar titulares o fuente..."}
              className={`w-full pl-8 pr-3 py-2 text-xs rounded-xl border focus:outline-none focus:ring-2 focus:ring-red-500/35 ${
                darkMode
                  ? "bg-gray-700 border-gray-600 text-white placeholder:text-gray-400"
                  : "bg-gray-50 border-gray-200 text-[#0D1D3A] placeholder:text-gray-400"
              }`}
            />
          </div>
        </div>
      </div>

      {/* Articles Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {[0, 1, 2, 3, 4, 5].map((idx) => (
            <div
              key={idx}
              className={`h-[250px] rounded-2xl border p-4 ${
                darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-[#EAECEF]"
              }`}
            >
              <div className="w-full h-full rounded-xl hso-skeleton" />
            </div>
          ))}
        </div>
      ) : !data?.items.length ? (
        <div
          className={`p-10 rounded-2xl border text-center ${
            darkMode ? "bg-gray-800 border-gray-700 text-gray-400" : "bg-white border-[#EAECEF] text-[#646E82]"
          }`}
        >
          <p className="text-sm font-medium">
            {status === "SOURCE_UNAVAILABLE"
              ? isEn
                ? "FuelTrack feed temporarily unavailable. Try refreshing shortly."
                : "Fuente FuelTrack temporalmente no disponible. Intenta actualizar en unos segundos."
              : isEn
              ? "No news articles found for the selected filters."
              : "No se encontraron noticias para los filtros seleccionados."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {data.items.map((article, idx) => (
            <motion.article
              key={article.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, delay: Math.min(idx * 0.03, 0.24) }}
              onClick={() => setActiveArticle(article)}
              className={`group rounded-2xl border p-5 flex flex-col justify-between gap-4 cursor-pointer transition-all hover:-translate-y-0.5 ${
                darkMode
                  ? "bg-gray-800 border-gray-700 hover:border-red-500/40"
                  : "bg-white border-[#EAECEF] hover:border-red-200 shadow-[0_4px_20px_rgba(0,0,0,0.03)] hover:shadow-[0_10px_28px_rgba(13,29,58,0.08)]"
              }`}
            >
              <div className="flex flex-col gap-3">
                {article.thumbnail_url && (
                  <div className="h-36 w-full rounded-xl overflow-hidden bg-slate-100 dark:bg-gray-900">
                    <img
                      src={article.thumbnail_url}
                      alt={article.title}
                      loading="lazy"
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      onError={(e) => {
                        (e.currentTarget.parentElement as HTMLElement).style.display = "none";
                      }}
                    />
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-bold px-2.5 py-0.5 rounded-full bg-red-500/10 text-red-600 dark:text-red-300">
                    {article.category}
                  </span>
                  <span className={`truncate tabular-nums ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                    {article.published_at.slice(0, 16).replace("T", " ")}
                  </span>
                </div>

                <h3
                  className={`text-sm font-bold leading-snug line-clamp-2 group-hover:text-red-600 transition-colors ${
                    darkMode ? "text-white" : "text-[#0D1D3A]"
                  }`}
                >
                  {article.title}
                </h3>

                <p className={`text-xs leading-relaxed line-clamp-3 ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                  {article.summary || article.body}
                </p>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-gray-700 flex items-center justify-between text-[11px]">
                <span className={`font-semibold truncate ${darkMode ? "text-gray-300" : "text-[#0D1D3A]"}`}>
                  {article.publisher}
                </span>
                <span className="text-red-600 dark:text-red-400 font-semibold">
                  {isEn ? "Read more" : "Leer más"} &rarr;
                </span>
              </div>
            </motion.article>
          ))}
        </div>
      )}

      {/* Article Detail Modal */}
      <AnimatePresence>
        {activeArticle && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
          >
            <div
              className="absolute inset-0 bg-black/50 backdrop-blur-xs"
              onClick={() => setActiveArticle(null)}
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.18 }}
              className={`relative z-10 w-full max-w-2xl max-h-[85vh] overflow-y-auto pagination-thin-scroll rounded-2xl border p-6 shadow-2xl ${
                darkMode ? "bg-gray-800 border-gray-700 text-white" : "bg-white border-[#EAECEF] text-[#0D1D3A]"
              }`}
            >
              <div className="flex items-start justify-between gap-4 mb-4">
                <div>
                  <span className="inline-block text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-red-500/10 text-red-600 dark:text-red-300 mb-2">
                    {activeArticle.category}
                  </span>
                  <h3 className="text-lg font-bold leading-snug">{activeArticle.title}</h3>
                  <p className={`text-xs mt-1 ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                    {activeArticle.publisher} &bull; {activeArticle.published_at.slice(0, 19).replace("T", " ")} UTC
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveArticle(null)}
                  className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer shrink-0"
                  aria-label="Close article"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className={`text-sm leading-relaxed space-y-3 mb-5 ${darkMode ? "text-gray-300" : "text-slate-700"}`}>
                <p>{activeArticle.body || activeArticle.summary}</p>
              </div>

              <div className="pt-4 border-t border-slate-100 dark:border-gray-700 flex flex-wrap items-center justify-between gap-3">
                <div className={`inline-flex items-center gap-1.5 text-[11px] ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                  <span>
                    {isEn ? "Verified note" : "Nota verificada"} &bull;{" "}
                    {new Date(activeArticle.published_at).toLocaleString(isEn ? "en-US" : "es-ES")}
                  </span>
                </div>

                {activeArticle.url && (
                  <a
                    href={activeArticle.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold transition-colors"
                  >
                    <span>{isEn ? "Original source" : "Fuente original"}</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default NewsPanel;
