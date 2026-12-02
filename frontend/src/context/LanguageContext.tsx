import React, { createContext, useContext, useState } from "react";
import { Language, translations } from "../i18n/translations";

interface LanguageContextValue {
  lang: Language;
  setLang: (lang: Language) => void;
  toggleLang: () => void;
  t: (typeof translations)["es"] | (typeof translations)["en"];
}

const LanguageContext = createContext<LanguageContextValue | undefined>(undefined);

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<Language>(() => {
    try {
      const saved = localStorage.getItem("hso_lang");
      if (saved === "es" || saved === "en") return saved;
    } catch {
      // Ignore storage errors
    }
    return "es";
  });

  const setLang = (next: Language) => {
    setLangState(next);
    try {
      localStorage.setItem("hso_lang", next);
    } catch {
      // Ignore storage errors
    }
  };

  const toggleLang = () => setLang(lang === "es" ? "en" : "es");

  return (
    <LanguageContext.Provider value={{ lang, setLang, toggleLang, t: translations[lang] }}>
      {children}
    </LanguageContext.Provider>
  );
};

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error("useLanguage must be used within LanguageProvider");
  return ctx;
}
