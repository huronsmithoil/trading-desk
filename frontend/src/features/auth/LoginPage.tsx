import React, { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, Eye, EyeOff, Globe, Lock, Mail } from "lucide-react";
import toast from "react-hot-toast";
import AuthBrandingCard from "./AuthBrandingCard";
import RegisterForm from "./RegisterForm";
import RecoveryForm from "./RecoveryForm";
import { authApi } from "../../services/authApi";
import { extractApiError } from "../../services/httpClient";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../context/LanguageContext";

type AuthViewMode = "login" | "register" | "recovery";

interface LoginPageProps {
  initialForm?: AuthViewMode;
}

const LoginPage: React.FC<LoginPageProps> = ({ initialForm = "login" }) => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { setSession } = useAuth();
  const { t, lang, toggleLang } = useLanguage();

  const [mode, setMode] = useState<AuthViewMode>(() => {
    const q = searchParams.get("form");
    if (q === "register" || q === "recovery") return q;
    return initialForm;
  });

  useEffect(() => {
    const q = searchParams.get("form");
    if (q === "register" || q === "recovery" || q === "login") {
      setMode(q);
    } else {
      setMode(initialForm);
    }
  }, [initialForm, searchParams]);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [showPwd, setShowPwd] = useState(false);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState("");
  const [notActivated, setNotActivated] = useState(false);
  const [resending, setResending] = useState(false);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setApiError("");
    setNotActivated(false);

    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setApiError("Please enter a valid email address.");
      return;
    }
    if (!password) {
      setApiError("Password is required.");
      return;
    }

    setLoading(true);
    try {
      const res = await authApi.login(email.trim(), password);
      setSession(res.access_token, res.refresh_token, res.user || null, remember);
      toast.success("HSO Trading — Session active");
      navigate("/home", { replace: true });
    } catch (err) {
      const detail = extractApiError(err, "Login failed");
      if (detail === "ACCOUNT_NOT_ACTIVATED") {
        setNotActivated(true);
        setApiError(t.auth.notActivatedError);
      } else {
        setApiError(detail);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleResendFromLogin = async () => {
    if (!email.trim()) return;
    setResending(true);
    try {
      await authApi.resendActivation(email.trim());
      toast.success(t.auth.resendSuccess);
    } catch (err) {
      toast.error(extractApiError(err, "Failed to resend email"));
    } finally {
      setResending(false);
    }
  };

  return (
    <div
      className="min-h-[100svh] relative flex md:items-center items-start justify-center pt-16 pb-10 sm:py-10 px-4 bg-[url('/Background.webp')] bg-cover bg-center bg-no-repeat overflow-x-hidden"
    >
      <div className="pointer-events-none absolute inset-0 bg-slate-950/20" />

      {/* Top Navigation Controls */}
      <div className="absolute top-4 left-4 right-4 md:top-6 md:left-6 md:right-6 z-40 flex items-center justify-between">
        <button
          type="button"
          onClick={() => navigate("/")}
          className="inline-flex items-center gap-2 bg-white/85 hover:bg-white text-red-600 px-3.5 py-2 rounded-full shadow-[0_2px_8px_rgba(0,0,0,0.08)] text-xs sm:text-sm font-semibold transition-all cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{t.nav.back}</span>
        </button>

        <button
          type="button"
          onClick={toggleLang}
          className="inline-flex items-center gap-1.5 bg-white/85 hover:bg-white text-slate-800 px-3 py-1.5 rounded-full text-xs font-semibold shadow-sm transition-colors cursor-pointer"
        >
          <Globe className="w-3.5 h-3.5 text-red-600" />
          <span>{lang.toUpperCase()}</span>
        </button>
      </div>

      <div className="relative z-10 grid grid-cols-12 w-full max-w-[1200px] items-center gap-y-8">
        {/* Left Branding Column */}
        <div className="col-span-full md:col-span-5 flex flex-col justify-center items-center md:items-start px-2 sm:px-6">
          <AuthBrandingCard />
        </div>

        {/* Right Form Card */}
        <div className="col-span-full md:col-span-6 md:col-start-7 lg:col-start-8 flex justify-center items-center">
          <div className="w-full max-w-lg bg-white rounded-3xl p-6 md:p-8 shadow-xl border border-slate-100">
            <AnimatePresence mode="wait">
              {mode === "login" && (
                <motion.div
                  key="login"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.22 }}
                >
                  <h2 className="text-2xl sm:text-3xl font-bold text-gray-800">{t.auth.welcomeBack}</h2>
                  <p className="text-sm text-gray-500 mt-1 mb-6">{t.auth.loginSubtitle}</p>

                  {apiError && (
                    <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs sm:text-sm text-red-700 space-y-2">
                      <p className="font-medium">{apiError}</p>
                      {notActivated && (
                        <button
                          type="button"
                          onClick={handleResendFromLogin}
                          disabled={resending}
                          className="text-xs font-bold underline text-red-800 hover:text-red-950 cursor-pointer"
                        >
                          {resending ? t.auth.resending : t.auth.resendEmail}
                        </button>
                      )}
                    </div>
                  )}

                  <form onSubmit={handleLoginSubmit} className="space-y-4" noValidate>
                    <div>
                      <label className="block text-xs font-semibold text-gray-700 mb-1">{t.auth.emailLabel}</label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="email"
                          value={email}
                          onChange={(e) => {
                            setEmail(e.target.value);
                            setApiError("");
                          }}
                          placeholder={t.auth.emailPlaceholder}
                          autoComplete="email"
                          className="w-full pl-9 pr-3 py-2.5 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-red-500"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-gray-700 mb-1">{t.auth.passwordLabel}</label>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type={showPwd ? "text" : "password"}
                          value={password}
                          onChange={(e) => {
                            setPassword(e.target.value);
                            setApiError("");
                          }}
                          placeholder={t.auth.passwordPlaceholder}
                          autoComplete="current-password"
                          className="w-full pl-9 pr-10 py-2.5 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-red-500"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPwd((v) => !v)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
                          tabIndex={-1}
                        >
                          {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
                      <label className="flex items-center gap-2 text-gray-600 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={remember}
                          onChange={(e) => setRemember(e.target.checked)}
                          className="w-4 h-4 accent-red-600 rounded"
                        />
                        <span>{t.auth.rememberMe}</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => setMode("recovery")}
                        className="text-red-600 font-semibold hover:text-red-700 cursor-pointer"
                      >
                        {t.auth.forgotPassword}
                      </button>
                    </div>

                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full py-3 px-4 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white font-bold text-sm uppercase tracking-wider shadow-md transition-all cursor-pointer"
                    >
                      {loading ? t.auth.processing : t.auth.logIn}
                    </button>
                  </form>

                  <div className="mt-6 text-center text-xs sm:text-sm text-gray-600">
                    {t.auth.noAccount}{" "}
                    <button
                      type="button"
                      onClick={() => setMode("register")}
                      className="text-red-600 font-bold hover:text-red-700 cursor-pointer"
                    >
                      {t.auth.signUp}
                    </button>
                  </div>

                  <p className="mt-5 text-center text-[11px] text-gray-400">
                    &copy; Copyright HSO Trading. All rights reserved.
                  </p>
                </motion.div>
              )}

              {mode === "register" && <RegisterForm key="register" onSwitchToLogin={() => setMode("login")} />}

              {mode === "recovery" && <RecoveryForm key="recovery" onSwitchToLogin={() => setMode("login")} />}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </div>
  );
};

export default LoginPage;
