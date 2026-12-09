import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, Calculator, CheckCircle2, Droplets, Layers, RefreshCw, Send, ShieldCheck, X } from "lucide-react";
import toast from "react-hot-toast";
import { extractApiError } from "../../services/httpClient";
import {
  MarketItem,
  QuoteIncoterm,
  QuotePreviewResponse,
  formatMarketPrice,
  previewFuelTrackQuote,
  submitFuelTrackQuoteToOdoo,
} from "../../services/marketApi";
import { useTheme } from "../../context/ThemeContext";
import { useLanguage } from "../../context/LanguageContext";

interface FuelTrackQuoteModalProps {
  asset: MarketItem | null;
  initialMode: "physical" | "digital";
  onClose: () => void;
}

const INCOTERMS: QuoteIncoterm[] = ["EXW", "FCA", "FOB", "CFR", "CIF", "DAP", "DDP"];

const FuelTrackQuoteModal: React.FC<FuelTrackQuoteModalProps> = ({
  asset,
  initialMode,
  onClose,
}) => {
  const { darkMode } = useTheme();
  const { lang } = useLanguage();
  const isEn = lang === "en";
  const [marketMode, setMarketMode] = useState<"physical" | "digital">(initialMode);
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [quantity, setQuantity] = useState("1000");
  const [incoterm, setIncoterm] = useState<QuoteIncoterm>("FOB");
  const [quote, setQuote] = useState<QuotePreviewResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [submittingOdoo, setSubmittingOdoo] = useState(false);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!asset) return;
    const validMode = asset.is_physical_eligible ? initialMode : "digital";
    setMarketMode(validMode);
    setSide("buy");
    setQuantity(asset.unit.includes("gal") ? "10000" : "1000");
    setQuote(null);
    setSubmittedRef(null);
    setErrorMsg(null);
  }, [asset, initialMode]);

  const handleSubmitToOdoo = async () => {
    if (!asset || !quote) return;
    setSubmittingOdoo(true);
    setErrorMsg(null);
    try {
      const res = await submitFuelTrackQuoteToOdoo({
        symbol: quote.symbol,
        market_mode: quote.market_mode,
        side: quote.side,
        quantity: quote.quantity,
        incoterm: (quote.incoterm as QuoteIncoterm | null) || undefined,
        origin_hub: quote.basin_hub || undefined,
        executed_unit_price: quote.executed_unit_price,
        total_notional_usd: quote.total_notional_usd,
        integrity_hash: quote.integrity_hash,
      });
      setSubmittedRef(res.quote_ref);
      toast.success(
        isEn ? `Quote ${res.quote_ref} logged in Odoo CRM` : `Cotización ${res.quote_ref} registrada en Odoo CRM`
      );
    } catch (err) {
      const msg = extractApiError(
        err,
        isEn ? "Could not log quote in Odoo." : "No se pudo registrar la cotización en Odoo."
      );
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSubmittingOdoo(false);
    }
  };

  const runPreview = async () => {
    if (!asset) return;
    const qtyNum = Number(quantity);
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      setErrorMsg(isEn ? "Enter a valid quantity greater than 0." : "Ingresa una cantidad válida mayor a 0.");
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await previewFuelTrackQuote({
        symbol: asset.symbol,
        market_mode: marketMode,
        side,
        quantity: qtyNum,
        incoterm: marketMode === "physical" ? incoterm : undefined,
      });
      setQuote(res);
    } catch (err) {
      setQuote(null);
      setErrorMsg(
        extractApiError(
          err,
          isEn ? "Could not compute quote in FuelTrack." : "No se pudo calcular la cotización en FuelTrack."
        )
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!asset) return;
    runPreview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asset?.symbol, marketMode, side, incoterm]);

  return (
    <AnimatePresence>
      {asset && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <div className="absolute inset-0 bg-black/55 backdrop-blur-xs" onClick={onClose} />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ duration: 0.2 }}
            className={`relative z-10 w-full max-w-xl rounded-2xl border shadow-2xl overflow-hidden ${
              darkMode ? "bg-gray-900 border-gray-700 text-white" : "bg-white border-[#EAECEF] text-[#0D1D3A]"
            }`}
          >
            {/* Top Header */}
            <div
              className={`flex items-start justify-between gap-4 px-6 py-4 border-b ${
                darkMode ? "border-gray-800 bg-gray-900" : "border-[#EAECEF] bg-slate-50/70"
              }`}
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-red-600/12 border border-red-500/30 flex items-center justify-center text-red-600 dark:text-red-400">
                  <Calculator className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold">
                      {isEn ? "FuelTrack Quote Engine" : "Motor de Cotización FuelTrack"}
                    </h3>
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-red-600/10 text-red-600 dark:text-red-400">
                      {asset.symbol}
                    </span>
                  </div>
                  <p className={`text-xs truncate max-w-md ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                    {asset.name} &bull; {isEn ? "SOX 404 Live Bid/Ask Standard" : "Estándar SOX 404 Bid/Ask en Vivo"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg hover:bg-gray-200/70 dark:hover:bg-gray-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              {/* Dual Mode Selector: Physical vs Digital */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={!asset.is_physical_eligible}
                  onClick={() => setMarketMode("physical")}
                  className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-left transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                    marketMode === "physical"
                      ? "border-emerald-500 bg-emerald-500/10"
                      : darkMode
                      ? "border-gray-700 bg-gray-800/60"
                      : "border-[#EAECEF] bg-slate-50"
                  }`}
                >
                  <Droplets className={`w-4 h-4 shrink-0 ${marketMode === "physical" ? "text-emerald-500" : "text-slate-400"}`} />
                  <div>
                    <div className="text-xs font-bold">{isEn ? "Physical Market" : "Mercado Físico"}</div>
                    <div className={`text-[10px] ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                      {asset.is_physical_eligible
                        ? "Oil & Gas + Incoterms"
                        : isEn
                        ? "Available in Digital only"
                        : "Solo disponible en Digital"}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setMarketMode("digital")}
                  className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                    marketMode === "digital"
                      ? "border-red-500 bg-red-500/10"
                      : darkMode
                      ? "border-gray-700 bg-gray-800/60"
                      : "border-[#EAECEF] bg-slate-50"
                  }`}
                >
                  <Layers className={`w-4 h-4 shrink-0 ${marketMode === "digital" ? "text-red-500" : "text-slate-400"}`} />
                  <div>
                    <div className="text-xs font-bold">
                      {isEn ? "Digital Market (Paper)" : "Mercado Digital (Paper)"}
                    </div>
                    <div className={`text-[10px] ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                      {isEn ? "Hedge / Indexed Contract" : "Cobertura / Contrato Indexado"}
                    </div>
                  </div>
                </button>
              </div>

              {/* Operation Inputs */}
              <div className={`grid grid-cols-1 ${marketMode === "physical" ? "sm:grid-cols-3" : "sm:grid-cols-2"} gap-3`}>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider mb-1 opacity-75">
                    {isEn ? "Operation" : "Operación"}
                  </label>
                  <div className={`grid grid-cols-2 p-1 rounded-xl border ${darkMode ? "bg-gray-800 border-gray-700" : "bg-slate-100 border-slate-200"}`}>
                    {(
                      [
                        { key: "buy", label: isEn ? "Buy (Ask)" : "Compra (Ask)" },
                        { key: "sell", label: isEn ? "Sell (Bid)" : "Venta (Bid)" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => setSide(opt.key)}
                        className={`py-1.5 text-[11px] font-bold rounded-lg transition-colors cursor-pointer ${
                          side === opt.key
                            ? opt.key === "buy"
                              ? "bg-emerald-600 text-white"
                              : "bg-red-600 text-white"
                            : darkMode
                            ? "text-gray-400"
                            : "text-[#646E82]"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider mb-1 opacity-75">
                    {isEn ? "Volume" : "Volumen"} ({asset.unit.replace("USD/", "")})
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      step="any"
                      min="1"
                      value={quantity}
                      onChange={(e) => setQuantity(e.target.value)}
                      className={`w-full px-3 py-2 text-xs rounded-xl border tabular-nums focus:outline-none focus:ring-2 focus:ring-red-500/35 ${
                        darkMode ? "bg-gray-800 border-gray-700 text-white" : "bg-slate-50 border-slate-200 text-[#0D1D3A]"
                      }`}
                    />
                    <button
                      type="button"
                      onClick={runPreview}
                      title={isEn ? "Recalculate with live FuelTrack price" : "Recalcular con precio vivo FuelTrack"}
                      className={`px-2.5 rounded-xl border transition-colors cursor-pointer ${
                        darkMode ? "border-gray-700 hover:bg-gray-800" : "border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
                    </button>
                  </div>
                </div>

                {marketMode === "physical" && (
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider mb-1 opacity-75">
                      Incoterm 2020
                    </label>
                    <select
                      value={incoterm}
                      onChange={(e) => setIncoterm(e.target.value as QuoteIncoterm)}
                      className={`w-full px-3 py-2 text-xs rounded-xl border focus:outline-none ${
                        darkMode ? "bg-gray-800 border-gray-700 text-white" : "bg-slate-50 border-slate-200 text-[#0D1D3A]"
                      }`}
                    >
                      {INCOTERMS.map((ic) => (
                        <option key={ic} value={ic}>
                          {ic}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {errorMsg && (
                <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-red-500/40 bg-red-500/10 text-red-500 text-xs font-medium">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* Live SOX 404 Quote Result */}
              {quote && (
                <div
                  className={`rounded-2xl border p-4 space-y-3 ${
                    darkMode ? "bg-gray-800/70 border-gray-700" : "bg-slate-50/90 border-[#EAECEF]"
                  }`}
                >
                  <div className="grid grid-cols-3 gap-2.5 text-center">
                    <div className={`p-2.5 rounded-xl border ${darkMode ? "bg-gray-900 border-gray-700" : "bg-white border-[#EAECEF]"}`}>
                      <div className="text-[10px] uppercase font-semibold opacity-65">FuelTrack Bid</div>
                      <div className="text-xs sm:text-sm font-bold text-red-500 tabular-nums mt-0.5">
                        {formatMarketPrice(quote.bid_price, quote.unit)}
                      </div>
                    </div>
                    <div className={`p-2.5 rounded-xl border ${darkMode ? "bg-gray-900 border-gray-700" : "bg-white border-[#EAECEF]"}`}>
                      <div className="text-[10px] uppercase font-semibold opacity-65">SOX 404 Spot</div>
                      <div className="text-xs sm:text-sm font-bold tabular-nums mt-0.5">
                        {formatMarketPrice(quote.fueltrack_dynamic_price, quote.unit)}
                      </div>
                    </div>
                    <div className={`p-2.5 rounded-xl border ${darkMode ? "bg-gray-900 border-gray-700" : "bg-white border-[#EAECEF]"}`}>
                      <div className="text-[10px] uppercase font-semibold opacity-65">FuelTrack Ask</div>
                      <div className="text-xs sm:text-sm font-bold text-emerald-500 tabular-nums mt-0.5">
                        {formatMarketPrice(quote.ask_price, quote.unit)}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-dashed border-slate-300 dark:border-gray-700">
                    <div>
                      <div className="text-[11px] font-semibold opacity-75">
                        {isEn ? "Total Notional" : "Nocional Total"} ({quote.quantity.toLocaleString("en-US")} &times; {formatMarketPrice(quote.executed_unit_price, quote.unit)})
                      </div>
                      <div className="text-xs text-emerald-600 dark:text-emerald-400 font-medium mt-0.5">
                        Spread SOX 404: {quote.spread_bps} bps &bull;{" "}
                        {quote.incoterm ? `Incoterm ${quote.incoterm}` : isEn ? "Digital Settlement" : "Liquidación Digital"}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-lg sm:text-xl font-extrabold tabular-nums">
                        ${quote.total_notional_usd.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </div>
                      <div className="text-[10px] opacity-70">USD</div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] opacity-75 pt-1">
                    <span className="inline-flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                      {isEn ? "Updated:" : "Actualizado:"} {new Date(quote.source_timestamp).toLocaleString()}
                    </span>
                    <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-sans font-bold">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {isEn ? "Verified Price" : "Precio Verificado"}
                    </span>
                  </div>
                </div>
              )}
            </div>

            <div className={`flex flex-wrap items-center justify-between gap-2 px-6 py-4 border-t ${darkMode ? "border-gray-800" : "border-[#EAECEF]"}`}>
              <div className="text-xs">
                {submittedRef && (
                  <span className="inline-flex items-center gap-1.5 font-bold text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="w-4 h-4" />
                    {isEn ? "Logged in Odoo:" : "Registrada en Odoo:"} {submittedRef}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className={`px-4 py-2 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                    darkMode
                      ? "border-gray-700 text-gray-200 hover:bg-gray-800"
                      : "border-slate-200 text-gray-700 hover:bg-slate-100"
                  }`}
                >
                  {isEn ? "Close" : "Cerrar"}
                </button>
                <button
                  type="button"
                  disabled={!quote || loading || submittingOdoo}
                  onClick={handleSubmitToOdoo}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer transition-colors"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {submittingOdoo
                      ? isEn
                        ? "Sending to Odoo..."
                        : "Enviando a Odoo..."
                      : isEn
                        ? "Log Quote in Odoo"
                        : "Registrar Cotización en Odoo"}
                  </span>
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default FuelTrackQuoteModal;
