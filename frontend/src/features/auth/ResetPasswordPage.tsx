import React, { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowLeft, CheckCircle2, Eye, EyeOff, Lock } from "lucide-react";
import toast from "react-hot-toast";
import { authApi } from "../../services/authApi";
import { extractApiError } from "../../services/httpClient";
import { useLanguage } from "../../context/LanguageContext";

const ResetPasswordPage: React.FC = () => {
  const { lang } = useLanguage();
  const isEn = lang === "en";
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token = searchParams.get("token") || "";
  const email = searchParams.get("email") || "";

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPwd, setShowPwd] = useState(false);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  const isStrong =
    password.length >= 8 && /[A-Z]/.test(password) && /[a-z]/.test(password) && /\d/.test(password);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!token || !email) {
      setError(isEn ? "Invalid or missing reset parameters." : "Parámetros de restablecimiento inválidos o faltantes.");
      return;
    }
    if (!isStrong) {
      setError(
        isEn
          ? "Password must include 8+ characters, uppercase, lowercase, and a number."
          : "La contraseña debe tener 8+ caracteres, mayúscula, minúscula y número."
      );
      return;
    }
    if (password !== confirmPassword) {
      setError(isEn ? "Passwords do not match." : "Las contraseñas no coinciden.");
      return;
    }

    setLoading(true);
    try {
      await authApi.resetPassword(token, email, password);
      setDone(true);
      toast.success(isEn ? "Password updated successfully." : "Contraseña actualizada correctamente.");
    } catch (err) {
      setError(extractApiError(err, isEn ? "Failed to reset password." : "No se pudo restablecer la contraseña."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4 py-12">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-md bg-white rounded-3xl p-8 shadow-xl border border-slate-100"
      >
        {!done ? (
          <>
            <div className="mb-6">
              <div className="text-xl font-extrabold text-slate-900">
                HSO <span className="text-red-600">Trading</span>
              </div>
              <h2 className="text-2xl font-bold text-slate-900 mt-2">
                {isEn ? "Reset Your Password" : "Restablecer Contraseña"}
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                {isEn ? "Enter your new secure password below." : "Ingresa tu nueva contraseña segura abajo."}
              </p>
            </div>

            {error && (
              <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs sm:text-sm text-red-700 font-medium">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {isEn ? "New Password" : "Nueva Contraseña"}
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPwd ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={isEn ? "8+ chars, upper, lower, number" : "8+ caracteres, mayús., minús., número"}
                    className="w-full pl-9 pr-10 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-red-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwd((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 cursor-pointer"
                  >
                    {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {isEn ? "Confirm New Password" : "Confirmar Nueva Contraseña"}
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPwd ? "text" : "password"}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder={isEn ? "Confirm password" : "Confirmar contraseña"}
                    className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-red-500"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 px-4 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white font-bold text-sm uppercase tracking-wider cursor-pointer"
              >
                {loading ? (isEn ? "Updating..." : "Actualizando...") : isEn ? "Reset Password" : "Restablecer Contraseña"}
              </button>

              <button
                type="button"
                onClick={() => navigate("/login")}
                className="w-full py-2.5 px-4 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" /> {isEn ? "Back to Login" : "Volver al Login"}
              </button>
            </form>
          </>
        ) : (
          <div className="text-center py-4 space-y-4">
            <div className="mx-auto w-14 h-14 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600">
              <CheckCircle2 className="w-7 h-7" />
            </div>
            <h3 className="text-2xl font-bold text-slate-900">
              {isEn ? "Password Updated" : "Contraseña Actualizada"}
            </h3>
            <p className="text-sm text-slate-600">
              {isEn
                ? "All previous sessions were revoked for security."
                : "Todas las sesiones anteriores fueron revocadas por seguridad."}
            </p>
            <button
              type="button"
              onClick={() => navigate("/login")}
              className="w-full py-3 px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-sm cursor-pointer"
            >
              {isEn ? "Go to Login" : "Ir al Login"}
            </button>
          </div>
        )}
      </motion.div>
    </div>
  );
};

export default ResetPasswordPage;
