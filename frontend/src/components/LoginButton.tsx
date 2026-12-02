import React from "react";
import { useNavigate } from "react-router-dom";
import { LayoutDashboard, User } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";

interface LoginButtonProps {
  className?: string;
}

export const LoginButton: React.FC<LoginButtonProps> = ({ className = "" }) => {
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const { t } = useLanguage();

  if (isAuthenticated) {
    return (
      <button
        type="button"
        onClick={() => navigate("/home")}
        className={`text-[#DC2626] hover:text-[#991B1B] px-2 md:px-3 py-2 font-bold uppercase tracking-wider transition-colors duration-200 flex items-center gap-1.5 text-xs md:text-sm whitespace-nowrap cursor-pointer ${className}`}
        style={{ letterSpacing: "0.08em" }}
        aria-label={t.nav.dashboard}
      >
        <LayoutDashboard className="w-5 h-5 text-[#DC2626]" aria-hidden="true" />
        <span>{t.nav.dashboard}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => navigate("/login")}
      className={`text-[#14213D] hover:text-[#C8102E] px-2 md:px-3 py-2 font-bold uppercase tracking-wider transition-colors duration-200 flex items-center gap-1.5 text-xs md:text-sm whitespace-nowrap cursor-pointer ${className}`}
      style={{ letterSpacing: "0.08em" }}
      aria-label={t.nav.login}
    >
      <User className="w-5 h-5" aria-hidden="true" />
      <span>{t.nav.login}</span>
    </button>
  );
};
