import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Globe, Phone } from "lucide-react";
import { LoginButton } from "./LoginButton";
import { useLanguage } from "../context/LanguageContext";

export const PublicHeader: React.FC = () => {
  const { lang, toggleLang } = useLanguage();
  const [compactPhone, setCompactPhone] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.innerWidth < 1150 : false
  );

  useEffect(() => {
    const onResize = () => setCompactPhone(window.innerWidth < 1150);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  return (
    <header className="sticky top-0 z-40 w-full bg-white/90 backdrop-blur-md border-b border-slate-200/80 shadow-xs">
      <div className="max-w-7xl mx-auto px-4 sm:px-8 h-18 flex items-center justify-between gap-4">
        <Link to="/" className="flex items-center gap-3 no-underline">
          <img
            src={`${import.meta.env.BASE_URL}Logo-1.png`}
            alt="HSO Trading"
            className="h-9 sm:h-10 w-auto object-contain"
          />
          <div className="leading-tight hidden xs:block sm:block">
            <span className="block text-base font-extrabold text-[#14213D] tracking-tight">
              HSO <span className="text-[#DC2626]">Trading</span>
            </span>
            <span className="block text-[10px] uppercase tracking-widest text-slate-500 font-semibold">
              hsotrading.com
            </span>
          </div>
        </Link>

        <div className="flex items-center gap-2 sm:gap-4">
          <a
            href="tel:+18669545938"
            className="inline-flex items-center gap-1.5 text-[#293F61] hover:text-[#14213D] hover:bg-slate-100 px-2.5 py-2 rounded-full text-xs sm:text-sm font-medium transition-colors whitespace-nowrap"
            aria-label="+1 (866) 954-5938"
            title="+1 (866) 954-5938"
          >
            <Phone className="w-4 h-4" />
            {!compactPhone && <span className="tabular-nums">+1 (866) 954-5938</span>}
          </a>

          <button
            type="button"
            onClick={toggleLang}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
            title={lang === "en" ? "Switch to Spanish" : "Cambiar a Inglés"}
          >
            <Globe className="w-3.5 h-3.5 text-slate-500" />
            <span>{lang.toUpperCase()}</span>
          </button>

          <LoginButton />
        </div>
      </div>
    </header>
  );
};
