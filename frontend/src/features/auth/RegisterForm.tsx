import React, { useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Building2, CheckCircle2, Globe, Mail, Phone, Send, User } from "lucide-react";
import toast from "react-hot-toast";
import { ALL_COUNTRIES } from "./countries";
import { AccountType, authApi } from "../../services/authApi";
import { extractApiError } from "../../services/httpClient";
import { useLanguage } from "../../context/LanguageContext";

interface RegisterFormProps {
  onSwitchToLogin: () => void;
}

const RegisterForm: React.FC<RegisterFormProps> = ({ onSwitchToLogin }) => {
  const { lang, t } = useLanguage();
  const isEn = lang === "en";
  const [accountType, setAccountType] = useState<AccountType>("business");
  const [email, setEmail] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [company, setCompany] = useState("");
  const [website, setWebsite] = useState("");
  const [employeeCount, setEmployeeCount] = useState("");
  const [country, setCountry] = useState("United States of America");
  const [phone, setPhone] = useState("");
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [acceptPrivacy, setAcceptPrivacy] = useState(false);

  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState("");
  const [registeredEmail, setRegisteredEmail] = useState<string | null>(null);
  const [devActivationUrl, setDevActivationUrl] = useState<string | null>(null);

  const isBusiness = accountType === "business";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError(isEn ? "Please enter a valid email address." : "Ingresa un correo electrónico válido.");
      return;
    }
    if (!firstName.trim() || !lastName.trim()) {
      setError(isEn ? "First name and last name are required." : "El nombre y apellido son obligatorios.");
      return;
    }
    if (isBusiness && (!company.trim() || !website.trim() || !employeeCount.trim())) {
      setError(
        isEn
          ? "Company name, website, and employee count are required for Business accounts."
          : "Empresa, sitio web y cantidad de empleados son obligatorios para cuentas Empresariales."
      );
      return;
    }
    if (!country.trim() || !phone.trim()) {
      setError(isEn ? "Country and phone number are required." : "El país y número telefónico son obligatorios.");
      return;
    }
    if (!acceptTerms || !acceptPrivacy) {
      setError(
        isEn
          ? "Please accept both Terms & Conditions and Privacy Policy."
          : "Debes aceptar los Términos y Condiciones y la Política de Privacidad."
      );
      return;
    }

    setLoading(true);
    try {
      const res = await authApi.signup({
        account_type: accountType,
        email: email.trim(),
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        company: isBusiness ? company.trim() : null,
        website: isBusiness ? website.trim() : null,
        employee_count: isBusiness ? employeeCount.trim() : null,
        country: country.trim(),
        phone: phone.trim(),
      });
      setRegisteredEmail(res.email);
      setDevActivationUrl(res.dev_activation_url || null);
      toast.success(t.auth.signupSuccessTitle);
    } catch (err) {
      setError(extractApiError(err, isEn ? "Registration failed" : "Error en el registro"));
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (!registeredEmail) return;
    setResending(true);
    try {
      await authApi.resendActivation(registeredEmail);
      toast.success(t.auth.resendSuccess);
    } catch (err) {
      toast.error(
        extractApiError(err, isEn ? "Could not resend verification email" : "No se pudo reenviar el correo de verificación")
      );
    } finally {
      setResending(false);
    }
  };

  if (registeredEmail) {
    const devPath = devActivationUrl ? devActivationUrl.replace(/^https?:\/\/[^/]+/, "") : null;

    return (
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="text-center py-4 space-y-5">
        <div className="mx-auto w-16 h-16 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600">
          <CheckCircle2 className="w-8 h-8" />
        </div>
        <div>
          <h2 className="text-2xl font-bold text-slate-900">{t.auth.signupSuccessTitle}</h2>
          <p className="text-sm text-slate-600 mt-2 leading-relaxed">{t.auth.signupSuccessBody}</p>
          <p className="mt-3 inline-block px-3 py-1 rounded-full bg-slate-100 text-xs font-semibold text-slate-800">
            {registeredEmail}
          </p>
        </div>

        {devPath && (
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-left space-y-2">
            <p className="text-xs font-bold uppercase tracking-wider text-amber-800">
              {isEn
                ? "Local Test Mode (SMTP without configured password)"
                : "Modo Prueba Local (SMTP sin contraseña configurada)"}
            </p>
            <p className="text-xs text-amber-700">
              {isEn ? (
                <>
                  In production this link arrives via email from <strong>info@hsotrading.com</strong>. To test locally
                  right now:
                </>
              ) : (
                <>
                  En producción este enlace llega por correo desde <strong>info@hsotrading.com</strong>. Para probar
                  localmente ahora mismo:
                </>
              )}
            </p>
            <Link
              to={devPath}
              className="inline-flex items-center justify-center w-full py-2.5 px-4 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-colors"
            >
              {isEn ? "Open activation link →" : "Abrir enlace de activación →"}
            </Link>
          </div>
        )}

        <div className="flex flex-col gap-2.5 pt-2">
          <button
            type="button"
            onClick={handleResend}
            disabled={resending}
            className="w-full py-2.5 px-4 rounded-xl border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50 transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            <span>{resending ? t.auth.resending : t.auth.resendEmail}</span>
          </button>
          <button
            type="button"
            onClick={onSwitchToLogin}
            className="w-full py-2.5 px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-bold transition-colors cursor-pointer"
          >
            {t.auth.backToLogin}
          </button>
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>
      <h2 className="text-2xl sm:text-3xl font-bold text-slate-900">{t.auth.createAccountTitle}</h2>
      <p className="text-sm text-slate-500 mt-1 mb-5">{t.auth.createAccountSubtitle}</p>

      {error && (
        <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs sm:text-sm text-red-700 font-medium">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {/* Account Type Pill Selector (Zero Layout Shift) */}
        <div>
          <span className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-2">
            {t.auth.accountTypeLabel}
          </span>
          <div className="relative grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200">
            {(
              [
                { value: "business" as AccountType, label: t.auth.businessLabel, desc: t.auth.businessDesc, Icon: Building2 },
                { value: "natural" as AccountType, label: t.auth.naturalLabel, desc: t.auth.naturalDesc, Icon: User },
              ] as const
            ).map(({ value, label, desc, Icon }) => {
              const active = accountType === value;
              return (
                <button
                  key={value}
                  type="button"
                  onClick={() => {
                    setAccountType(value);
                    setError("");
                  }}
                  className={`relative z-10 flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-left transition-colors cursor-pointer ${
                    active ? "text-red-700" : "text-slate-500 hover:text-slate-700"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="account-type-pill"
                      className="absolute inset-0 -z-10 rounded-lg bg-white shadow-sm ring-1 ring-red-200"
                      transition={{ type: "spring", stiffness: 420, damping: 34 }}
                    />
                  )}
                  <span
                    className={`h-8 w-8 rounded-md flex items-center justify-center shrink-0 transition-colors ${
                      active ? "bg-red-600 text-white" : "bg-white text-slate-400"
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs sm:text-sm font-semibold truncate">{label}</span>
                    <span className="block text-[11px] text-slate-400 truncate">{desc}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Email */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">{t.auth.emailLabel}</label>
          <div className="relative">
            <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t.auth.emailPlaceholder}
              className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-red-500"
            />
          </div>
        </div>

        {/* First & Last Name */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{t.auth.firstName}</label>
            <input
              type="text"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              placeholder="Andrés"
              className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-red-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{t.auth.lastName}</label>
            <input
              type="text"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              placeholder="Flores"
              className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-red-500"
            />
          </div>
        </div>

        {/* Animated Business Fields */}
        <AnimatePresence initial={false}>
          {isBusiness && (
            <motion.div
              key="business-fields"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.25 }}
              className="overflow-hidden space-y-3"
            >
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{t.auth.company}</label>
                <div className="relative">
                  <Building2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={company}
                    onChange={(e) => setCompany(e.target.value)}
                    placeholder="HSO Energy Corp"
                    className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-red-500"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{t.auth.website}</label>
                  <div className="relative">
                    <Globe className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={website}
                      onChange={(e) => setWebsite(e.target.value)}
                      placeholder="https://company.com"
                      className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-red-500"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{t.auth.employeeCount}</label>
                  <select
                    value={employeeCount}
                    onChange={(e) => setEmployeeCount(e.target.value)}
                    className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-red-500"
                  >
                    <option value="">{t.auth.selectEmployees}</option>
                    <option value="1-10">1 - 10</option>
                    <option value="11-50">11 - 50</option>
                    <option value="51-200">51 - 200</option>
                    <option value="201-500">201 - 500</option>
                    <option value="500+">500+</option>
                  </select>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Country & Phone */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{t.auth.country}</label>
            <input
              list="hso-country-list"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              placeholder={t.auth.selectCountry}
              className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-red-500"
            />
            <datalist id="hso-country-list">
              {ALL_COUNTRIES.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {isBusiness ? t.auth.phoneCorp : t.auth.phonePersonal}
            </label>
            <div className="relative">
              <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+1 866 954 5938"
                className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-red-500"
              />
            </div>
          </div>
        </div>

        {/* Consents */}
        <div className="space-y-2 pt-1 text-xs text-slate-600">
          <label className="flex items-start gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={acceptTerms}
              onChange={(e) => setAcceptTerms(e.target.checked)}
              className="mt-0.5 accent-red-600"
            />
            <span>{t.auth.acceptTerms}</span>
          </label>
          <label className="flex items-start gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={acceptPrivacy}
              onChange={(e) => setAcceptPrivacy(e.target.checked)}
              className="mt-0.5 accent-red-600"
            />
            <span>{t.auth.acceptPrivacy}</span>
          </label>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full py-3 px-4 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white font-bold text-sm uppercase tracking-wider shadow-md transition-all cursor-pointer"
        >
          {loading ? t.auth.creatingAccount : t.auth.createAccountBtn}
        </button>

        <div className="text-center text-xs sm:text-sm text-slate-600 pt-1">
          {t.auth.hasAccount}{" "}
          <button
            type="button"
            onClick={onSwitchToLogin}
            className="text-red-600 font-bold hover:text-red-700 cursor-pointer"
          >
            {t.auth.logIn}
          </button>
        </div>
      </form>
    </motion.div>
  );
};

export default RegisterForm;
