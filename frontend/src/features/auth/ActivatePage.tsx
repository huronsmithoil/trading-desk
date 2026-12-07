import React, { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Eye, EyeOff, Lock, ShieldCheck } from "lucide-react";
import toast from "react-hot-toast";
import { ActivationInfo, authApi } from "../../services/authApi";
import { extractApiError } from "../../services/httpClient";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../context/LanguageContext";

function usePasswordStrength(password: string) {
  const checks = useMemo(
    () => ({
      length: password.length >= 8,
      uppercase: /[A-Z]/.test(password),
      lowercase: /[a-z]/.test(password),
      numbers: /\d/.test(password),
    }),
    [password]
  );
  const strength = useMemo(() => Object.values(checks).filter(Boolean).length, [checks]);
  return { checks, strength };
}

const ActivatePage: React.FC = () => {
  const { lang } = useLanguage();
  const isEn = lang === "en";
  const [searchParams] = useSearchParams();
  const token = useMemo(() => searchParams.get("t") || "", [searchParams]);
  const navigate = useNavigate();
  const { setSession } = useAuth();

  const [loading, setLoading] = useState(true);
  const [info, setInfo] = useState<ActivationInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pwd, setPwd] = useState("");
  const [pwd2, setPwd2] = useState("");
  const [showPwd, setShowPwd] = useState(false);
  const [showPwd2, setShowPwd2] = useState(false);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);

  const { checks, strength } = usePasswordStrength(pwd);

  useEffect(() => {
    let alive = true;
    (async () => {
      if (!token) {
        setError(isEn ? "Missing activation token." : "Token de activación faltante.");
        setLoading(false);
        return;
      }
      try {
        const data = await authApi.getActivationDetails(token);
        if (alive) setInfo(data);
      } catch (err) {
        if (alive) setError(extractApiError(err, isEn ? "Invalid or expired activation token." : "Token de activación inválido o expirado."));
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [token, isEn]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (strength < 4) {
      setError(
        isEn
          ? "Password must have 8+ characters, uppercase, lowercase, and a number."
          : "La contraseña debe tener 8+ caracteres, mayúscula, minúscula y número."
      );
      return;
    }
    if (pwd !== pwd2) {
      setError(isEn ? "Passwords do not match." : "Las contraseñas no coinciden.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const res = await authApi.completeActivation(token, pwd);
      setSession(res.access_token, res.refresh_token || null, res.user || null, true);
      setDone(true);
      toast.success(isEn ? "Account verified and activated!" : "¡Cuenta verificada y activada!");
      window.setTimeout(() => {
        navigate("/home", { replace: true });
      }, 1500);
    } catch (err) {
      setError(extractApiError(err, isEn ? "Could not activate account." : "No se pudo activar la cuenta."));
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#070e1b] text-slate-300 text-sm">
        {isEn ? "Validating verification link..." : "Validando enlace de verificación..."}
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#070e1b] bg-[url('/activation_bg.png')] bg-cover bg-bottom bg-no-repeat py-12 px-4 relative overflow-hidden">
      <div className="pointer-events-none absolute inset-0 bg-gray-900/40" />
      <div className="pointer-events-none absolute -top-40 -right-40 w-96 h-96 bg-red-600 rounded-full blur-[150px] opacity-20" />
      <div className="pointer-events-none absolute -bottom-40 -left-40 w-96 h-96 bg-red-900 rounded-full blur-[150px] opacity-25" />

      <div className="max-w-md w-full bg-gray-800/85 backdrop-blur-2xl p-8 rounded-3xl shadow-[0_8px_30px_rgb(0,0,0,0.5)] border border-gray-700 relative z-10 text-white">
        <AnimatePresence mode="wait">
          {!info && error ? (
            <motion.div key="invalid" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="text-center space-y-5">
              <div className="flex items-center justify-center gap-2.5">
                <img src="/Icon.png" alt="HSO Trading" className="w-8 h-8 object-contain" />
                <span className="text-3xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-red-500 to-red-700">
                  HSO Trading
                </span>
              </div>
              <h2 className="text-xl font-bold">{isEn ? "Account Activation" : "Activación de Cuenta"}</h2>
              <div className="bg-red-950/60 border border-red-500/40 text-red-200 px-4 py-3.5 rounded-xl text-sm">
                {error}
              </div>
              <button
                type="button"
                onClick={() => navigate("/login")}
                className="w-full py-3 px-4 rounded-xl bg-gray-700 hover:bg-gray-600 border border-gray-600 text-sm font-semibold cursor-pointer"
              >
                {isEn ? "Back to Login" : "Volver al Login"}
              </button>
            </motion.div>
          ) : !done ? (
            <motion.div key="form" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
              <div className="text-center mb-6">
                <div className="inline-flex items-center justify-center gap-2.5">
                  <img src="/Icon.png" alt="HSO Trading" className="w-8 h-8 object-contain" />
                  <span className="text-3xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-red-500 to-red-700 tracking-tight">
                    HSO Trading
                  </span>
                </div>
                <h2 className="text-xl font-bold mt-3">{isEn ? "Activate Your Account" : "Activa tu Cuenta"}</h2>
                <p className="text-xs text-gray-300 mt-1">
                  {isEn ? "Verified via" : "Verificado vía"}{" "}
                  <strong className="text-white">info@hsotrading.com</strong> &mdash;{" "}
                  {isEn ? "set your access password" : "define tu contraseña de acceso"}
                </p>
              </div>

              {info && (
                <div className="mb-6 p-4 bg-gray-900/80 border border-gray-700 rounded-2xl text-xs space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-gray-400">Email:</span>
                    <span className="font-semibold text-white">{info.email}</span>
                  </div>
                  {(info.first_name || info.last_name) && (
                    <div className="flex justify-between">
                      <span className="text-gray-400">{isEn ? "Name:" : "Nombre:"}</span>
                      <span className="font-semibold text-white">
                        {[info.first_name, info.last_name].filter(Boolean).join(" ")}
                      </span>
                    </div>
                  )}
                  {info.company && (
                    <div className="flex justify-between">
                      <span className="text-gray-400">{isEn ? "Company:" : "Empresa:"}</span>
                      <span className="font-semibold text-white">{info.company}</span>
                    </div>
                  )}
                </div>
              )}

              {error && (
                <div className="mb-4 p-3 rounded-xl bg-red-950/60 border border-red-500/40 text-red-200 text-xs">
                  {error}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-gray-300 mb-1.5">
                    {isEn ? "New Password" : "Nueva Contraseña"}
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-gray-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type={showPwd ? "text" : "password"}
                      value={pwd}
                      onChange={(e) => {
                        setPwd(e.target.value);
                        setError(null);
                      }}
                      placeholder={isEn ? "Create a strong password" : "Crea una contraseña segura"}
                      className="w-full pl-10 pr-10 py-3 bg-gray-900 border border-gray-700 rounded-xl text-sm text-white focus:outline-none focus:ring-2 focus:ring-red-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPwd((v) => !v)}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white cursor-pointer"
                    >
                      {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {pwd && (
                  <div className="p-3 rounded-xl bg-gray-900/60 border border-gray-800 space-y-2">
                    <div className="flex gap-1">
                      {[1, 2, 3, 4].map((lvl) => (
                        <div
                          key={lvl}
                          className={`h-1 flex-1 rounded-full ${
                            lvl <= strength
                              ? strength === 4
                                ? "bg-emerald-500"
                                : strength >= 3
                                ? "bg-amber-400"
                                : "bg-red-500"
                              : "bg-gray-800"
                          }`}
                        />
                      ))}
                    </div>
                    <div className="grid grid-cols-2 gap-1 text-[11px] text-gray-400">
                      <span className={checks.length ? "text-emerald-400" : ""}>
                        {checks.length ? "✓" : "○"} {isEn ? "8+ characters" : "8+ caracteres"}
                      </span>
                      <span className={checks.uppercase ? "text-emerald-400" : ""}>
                        {checks.uppercase ? "✓" : "○"} {isEn ? "Uppercase" : "Mayúscula"}
                      </span>
                      <span className={checks.lowercase ? "text-emerald-400" : ""}>
                        {checks.lowercase ? "✓" : "○"} {isEn ? "Lowercase" : "Minúscula"}
                      </span>
                      <span className={checks.numbers ? "text-emerald-400" : ""}>
                        {checks.numbers ? "✓" : "○"} {isEn ? "Number" : "Número"}
                      </span>
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-gray-300 mb-1.5">
                    {isEn ? "Confirm Password" : "Confirmar Contraseña"}
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-gray-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type={showPwd2 ? "text" : "password"}
                      value={pwd2}
                      onChange={(e) => {
                        setPwd2(e.target.value);
                        setError(null);
                      }}
                      placeholder={isEn ? "Re-type password" : "Repite la contraseña"}
                      className="w-full pl-10 pr-10 py-3 bg-gray-900 border border-gray-700 rounded-xl text-sm text-white focus:outline-none focus:ring-2 focus:ring-red-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPwd2((v) => !v)}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white cursor-pointer"
                    >
                      {showPwd2 ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {pwd2 && pwd === pwd2 && strength === 4 && (
                  <p className="text-xs text-emerald-400 flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5" /> {isEn ? "Passwords match" : "Las contraseñas coinciden"}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={saving || strength < 4 || pwd !== pwd2}
                  className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-red-600 to-red-800 hover:from-red-500 hover:to-red-700 disabled:opacity-50 text-white font-bold text-sm uppercase tracking-wider shadow-lg transition-all cursor-pointer"
                >
                  {saving ? (isEn ? "Activating..." : "Activando...") : isEn ? "Activate Account" : "Activar Cuenta"}
                </button>
              </form>
            </motion.div>
          ) : (
            <motion.div key="done" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="text-center py-6 space-y-4">
              <div className="mx-auto w-20 h-20 rounded-full bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center text-emerald-400">
                <ShieldCheck className="w-10 h-10" />
              </div>
              <h3 className="text-2xl font-bold">{isEn ? "Account Activated!" : "¡Cuenta Activada!"}</h3>
              <p className="text-sm text-gray-300">
                {isEn ? "Entering your HSO Trading Dashboard..." : "Ingresando a tu Dashboard HSO Trading..."}
              </p>
              <button
                type="button"
                onClick={() => navigate("/home", { replace: true })}
                className="w-full py-3 px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-sm cursor-pointer"
              >
                {isEn ? "Open Dashboard Now" : "Abrir Dashboard Ahora"}
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};

export default ActivatePage;
