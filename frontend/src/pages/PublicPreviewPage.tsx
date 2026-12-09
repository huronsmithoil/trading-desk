import React from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CheckCircle2, Mail, Phone, ShieldCheck } from "lucide-react";
import { PublicHeader } from "../components/PublicHeader";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";

const PublicPreviewPage: React.FC = () => {
  const { isAuthenticated, user } = useAuth();
  const { lang } = useLanguage();
  const isEn = lang === "en";

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <PublicHeader />

      <main className="flex-1 max-w-5xl mx-auto w-full px-4 sm:px-8 py-12 sm:py-16 space-y-8">
        <div className="bg-white rounded-3xl p-8 sm:p-10 shadow-sm border border-slate-200/80 space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-red-50 border border-red-200 text-red-700 text-xs font-bold uppercase tracking-wider">
            <span>{isEn ? "Local Desk Preview • Odoo 19 Bridge" : "Vista Local • Puente Odoo 19"}</span>
          </div>

          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-950">
            HSO <span className="text-red-600">Trading</span> &mdash;{" "}
            {isEn ? "Auth, Email & Floating Desk Actions" : "Auth, Correo y Botones Globales"}
          </h1>

          <p className="text-slate-600 text-sm sm:text-base max-w-2xl leading-relaxed">
            {isEn ? (
              <>
                Public pre-login pages remain on <strong>hsotrading.com</strong> (Odoo 19). This local view lets you
                test the dynamic <strong>LOG IN ↔ Dashboard</strong> header control, phone link, floating{" "}
                <strong>WhatsApp / Phone</strong> shortcuts (bottom right), and the full registration,{" "}
                <strong>info@hsotrading.com</strong> verification, and login flow.
              </>
            ) : (
              <>
                Las páginas públicas previas al login se conservan intactas en <strong>hsotrading.com</strong> (Odoo 19).
                Esta vista local te permite probar el botón dinámico{" "}
                <strong>LOG IN ↔ Dashboard</strong>, el teléfono del header, los botones flotantes{" "}
                <strong>WhatsApp / Teléfono</strong> (esquina inferior derecha) y todo el flujo de registro,
                verificación vía <strong>info@hsotrading.com</strong> y login.
              </>
            )}
          </p>

          <div className="flex flex-wrap gap-3 pt-2">
            {isAuthenticated ? (
              <Link
                to="/home"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-sm shadow-sm transition-colors"
              >
                <span>{isEn ? `Go to Dashboard (${user?.email})` : `Ir al Dashboard (${user?.email})`}</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-sm shadow-sm transition-colors"
                >
                  <span>{isEn ? "Test Login" : "Probar Login"}</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  to="/register"
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-sm shadow-sm transition-colors"
                >
                  <span>{isEn ? "Register User" : "Registrar Usuario"}</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white rounded-2xl p-5 border border-slate-200/80 space-y-2">
            <Mail className="w-5 h-5 text-red-600" />
            <h2 className="font-bold text-sm text-slate-900">
              {isEn ? "Verification Mailer" : "Correo Verificador"}
            </h2>
            <p className="text-xs text-slate-600">
              {isEn ? (
                <>
                  Account activation and recovery unified under <strong>info@hsotrading.com</strong>.
                </>
              ) : (
                <>
                  Activación y recuperación unificadas bajo <strong>info@hsotrading.com</strong>.
                </>
              )}
            </p>
          </div>
          <div className="bg-white rounded-2xl p-5 border border-slate-200/80 space-y-2">
            <Phone className="w-5 h-5 text-emerald-600" />
            <h2 className="font-bold text-sm text-slate-900">
              {isEn ? "WhatsApp & 1:1 Line" : "WhatsApp & Teléfono 1:1"}
            </h2>
            <p className="text-xs text-slate-600">
              {isEn ? (
                <>
                  WhatsApp <code>+16625055091</code> and voice line <code>+1 (866) 954-5938</code> active with persistent
                  session support.
                </>
              ) : (
                <>
                  WhatsApp <code>+16625055091</code> y línea <code>+1 (866) 954-5938</code> activos con sesión persistente.
                </>
              )}
            </p>
          </div>
          <div className="bg-white rounded-2xl p-5 border border-slate-200/80 space-y-2">
            <ShieldCheck className="w-5 h-5 text-blue-600" />
            <h2 className="font-bold text-sm text-slate-900">
              {isEn ? "Active Trading Scope" : "Alcance del Desk"}
            </h2>
            <p className="text-xs text-slate-600">
              <CheckCircle2 className="w-3.5 h-3.5 inline text-emerald-600 mr-1" />
              {isEn
                ? "FuelTrack Oil & Gas physical benchmarks, Incoterms 2020 analytics, KYC compliance, and Odoo 19 integration."
                : "Benchmarks físicos FuelTrack Oil & Gas, analítica Incoterms 2020, cumplimiento KYC e integración Odoo 19."}
            </p>
          </div>
        </div>
      </main>
    </div>
  );
};

export default PublicPreviewPage;
