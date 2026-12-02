import React from "react";
import { Mail, ShieldCheck } from "lucide-react";
import { useLanguage } from "../../context/LanguageContext";

interface AuthBrandingCardProps {
  className?: string;
}

const AuthBrandingCard: React.FC<AuthBrandingCardProps> = ({ className = "" }) => {
  const { t } = useLanguage();

  return (
    <div
      className={`bg-white/85 backdrop-blur-md rounded-3xl px-6 sm:px-8 py-7 sm:py-10 shadow-[0_10px_34px_-4px_rgba(0,0,0,0.22)] ring-1 ring-black/5 w-full max-w-[340px] sm:max-w-[380px] flex flex-col items-center text-center select-none ${className}`}
    >
      <div className="flex items-center justify-center gap-3 mb-4 sm:mb-5">
        <img src="/Logo-1.png" alt="HSO Trading" className="h-11 sm:h-14 w-auto object-contain" loading="eager" />
      </div>

      <p className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight mb-1">
        HSO <span className="text-red-600">Trading</span>
      </p>
      <p className="text-[11px] uppercase tracking-[0.16em] text-slate-500 font-semibold mb-5">
        {t.brandTagline}
      </p>

      <div className="inline-flex mb-5">
        <span className="text-[11px] sm:text-[12px] font-semibold text-red-600 bg-white/80 px-4 sm:px-6 py-2 rounded-lg border border-red-200 shadow-xs">
          Physical Oil &amp; Gas Platform
        </span>
      </div>

      <div className="w-full space-y-2 text-left bg-slate-900/5 border border-slate-900/10 rounded-2xl p-3.5 text-[11px] text-slate-700">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          <span>93 Sovereign Physical Streams</span>
        </div>
        <div className="flex items-center gap-2">
          <Mail className="w-3.5 h-3.5 text-red-600 shrink-0" />
          <span>
            Verified via <strong className="text-slate-900">info@hsotrading.com</strong>
          </span>
        </div>
      </div>
    </div>
  );
};

export default AuthBrandingCard;
