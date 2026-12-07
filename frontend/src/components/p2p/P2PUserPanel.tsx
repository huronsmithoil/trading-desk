import React, { useMemo } from "react";
import { CheckCircle2, CreditCard, Layers, ShieldCheck } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../context/LanguageContext";

interface P2PUserPanelProps {
  darkMode: boolean;
}

const P2PUserPanel: React.FC<P2PUserPanelProps> = ({ darkMode }) => {
  const { user } = useAuth();
  const { lang } = useLanguage();
  const isEn = lang === "en";

  const isKycApproved = (user?.kyc_status || "").toUpperCase() === "APPROVED";

  const displayName = useMemo(() => {
    const fn = (user?.first_name || "").trim();
    const ln = (user?.last_name || "").trim();
    if (fn || ln) return `${fn} ${ln}`.trim();
    const prefix = (user?.email || "trader").split("@")[0];
    return prefix.charAt(0).toUpperCase() + prefix.slice(1);
  }, [user]);

  const initials = useMemo(() => displayName.slice(0, 2).toUpperCase(), [displayName]);

  return (
    <div
      className={`flex flex-col h-full overflow-y-auto p-4 transition-colors duration-200 select-none pagination-thin-scroll ${
        darkMode ? "bg-[#080d16] text-white" : "bg-white text-[#0D1D3A]"
      }`}
    >
      {/* Trader Desk Identity Card */}
      <div
        className={`p-4 rounded-2xl border mb-4 transition-all ${
          darkMode
            ? "bg-gradient-to-b from-[#0e1626] to-[#0a101d] border-slate-800/80 shadow-lg shadow-black/20"
            : "bg-gradient-to-b from-slate-50 to-white border-slate-200 shadow-sm"
        }`}
      >
        <div className="flex items-center gap-3 mb-3">
          <div className="relative shrink-0">
            <div className="w-12 h-12 rounded-xl bg-gradient-to-tr from-red-600 via-rose-500 to-red-600 flex items-center justify-center text-white text-base font-black shadow-md shadow-red-950/30 border border-red-500/30">
              {initials}
            </div>
            <div
              className={`absolute -bottom-1 -right-1 w-4 h-4 rounded-full ${
                isKycApproved ? "bg-emerald-500" : "bg-amber-500"
              } border-2 ${darkMode ? "border-[#080d16]" : "border-white"} flex items-center justify-center text-white`}
              title={isKycApproved ? (isEn ? "Verified" : "Verificado") : isEn ? "KYC Pending" : "KYC Pendiente"}
            >
              <CheckCircle2 size={10} />
            </div>
          </div>

          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-extrabold tracking-tight truncate leading-tight">{displayName}</h3>
            <div
              className={`inline-flex items-center gap-1 px-2 py-0.5 mt-1 rounded-full text-[9px] font-bold uppercase tracking-wider border ${
                isKycApproved
                  ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/25"
                  : "bg-amber-500/10 text-amber-500 border-amber-500/25"
              }`}
            >
              <ShieldCheck size={11} />
              <span>
                {isKycApproved
                  ? isEn
                    ? "Verified Desk"
                    : "Mesa Verificada"
                  : isEn
                  ? "KYC Pending"
                  : "KYC Pendiente"}
              </span>
            </div>
          </div>
        </div>

        <div
          className={`grid grid-cols-2 gap-2 pt-2.5 border-t text-[11px] ${
            darkMode ? "border-slate-800/80 text-slate-400" : "border-slate-100 text-slate-500"
          }`}
        >
          <div className="flex flex-col">
            <span className="text-[10px] uppercase font-semibold">{isEn ? "KYC Gate" : "Compuerta KYC"}</span>
            <span className="font-bold text-emerald-500 text-xs">{user?.kyc_gate || "G0"}</span>
          </div>
          <div className="flex flex-col text-right">
            <span className="text-[10px] uppercase font-semibold">{isEn ? "Settlement" : "Liquidación"}</span>
            <span className={`font-bold text-xs ${darkMode ? "text-slate-200" : "text-slate-800"}`}>
              {isEn ? "HSO Escrow" : "Escrow HSO"}
            </span>
          </div>
        </div>
      </div>

      {/* Payment Methods (Empty state until DB-backed payment methods are added) */}
      <div className="mb-4">
        <div className="flex items-center justify-between mb-2">
          <span
            className={`text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5 ${
              darkMode ? "text-slate-400" : "text-slate-500"
            }`}
          >
            <CreditCard size={13} className="text-red-500" />
            <span>{isEn ? "Payment Methods" : "Métodos de Pago"}</span>
          </span>
        </div>
        <div
          className={`p-3 rounded-xl border text-xs ${
            darkMode ? "bg-slate-900/40 border-slate-800 text-slate-400" : "bg-slate-50 border-slate-200 text-slate-500"
          }`}
        >
          {isEn ? "No payment methods configured." : "Sin métodos de pago configurados."}
        </div>
      </div>

      {/* User P2P Commodities (Zero static items; DB-backed empty state) */}
      <div className="mb-4">
        <div className="flex items-center justify-between mb-2">
          <span
            className={`text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5 ${
              darkMode ? "text-slate-400" : "text-slate-500"
            }`}
          >
            <Layers size={13} className="text-red-500" />
            <span>{isEn ? "My Commodities" : "Mis Commodities"}</span>
          </span>
          <span
            className={`text-[10px] font-bold px-1.5 py-0.5 rounded tabular-nums ${
              darkMode ? "bg-slate-800 text-slate-400" : "bg-slate-100 text-slate-500"
            }`}
          >
            0
          </span>
        </div>
        <div
          className={`p-3 rounded-xl border text-xs ${
            darkMode ? "bg-slate-900/40 border-slate-800 text-slate-400" : "bg-slate-50 border-slate-200 text-slate-500"
          }`}
        >
          {isEn ? "No commodities in your P2P balance yet." : "Aún no tienes commodities en tu base P2P."}
        </div>
      </div>
    </div>
  );
};

export default P2PUserPanel;
