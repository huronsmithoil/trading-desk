import React from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CheckCircle2, Mail, Phone, ShieldCheck } from "lucide-react";
import { PublicHeader } from "../components/PublicHeader";
import { useAuth } from "../context/AuthContext";

const PublicPreviewPage: React.FC = () => {
  const { isAuthenticated, user } = useAuth();

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <PublicHeader />

      <main className="flex-1 max-w-5xl mx-auto w-full px-4 sm:px-8 py-12 sm:py-16 space-y-8">
        <div className="bg-white rounded-3xl p-8 sm:p-10 shadow-sm border border-slate-200/80 space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-red-50 border border-red-200 text-red-700 text-xs font-bold uppercase tracking-wider">
            <span>Fase 1A Local Preview &bull; Header Odoo 19 Bridge</span>
          </div>

          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-950">
            HSO <span className="text-red-600">Trading</span> &mdash; Auth, Correo y Botones Globales
          </h1>

          <p className="text-slate-600 text-sm sm:text-base max-w-2xl leading-relaxed">
            Las páginas públicas previas al login se conservan intactas en <strong>hsotrading.com</strong> (Odoo 19).
            Esta vista local te permite probar el botón dinámico{" "}
            <strong>LOG IN ↔ Dashboard</strong>, el teléfono del header, los botones flotantes{" "}
            <strong>WhatsApp / Teléfono</strong> (esquina inferior derecha) y todo el flujo de registro, verificación vía{" "}
            <strong>info@hsotrading.com</strong> y login.
          </p>

          <div className="flex flex-wrap gap-3 pt-2">
            {isAuthenticated ? (
              <Link
                to="/home"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-sm shadow-sm transition-colors"
              >
                <span>Ir al Dashboard ({user?.email})</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-sm shadow-sm transition-colors"
                >
                  <span>Probar Login</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  to="/register"
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-sm shadow-sm transition-colors"
                >
                  <span>Registrar Usuario</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white rounded-2xl p-5 border border-slate-200/80 space-y-2">
            <Mail className="w-5 h-5 text-red-600" />
            <h2 className="font-bold text-sm text-slate-900">Correo Verificador</h2>
            <p className="text-xs text-slate-600">
              Activación y recuperación unificadas bajo <strong>info@hsotrading.com</strong>.
            </p>
          </div>
          <div className="bg-white rounded-2xl p-5 border border-slate-200/80 space-y-2">
            <Phone className="w-5 h-5 text-emerald-600" />
            <h2 className="font-bold text-sm text-slate-900">WhatsApp &amp; Teléfono 1:1</h2>
            <p className="text-xs text-slate-600">
              WhatsApp <code>+16625055091</code> y línea <code>+1 (866) 954-5938</code> activos con sesión persistente.
            </p>
          </div>
          <div className="bg-white rounded-2xl p-5 border border-slate-200/80 space-y-2">
            <ShieldCheck className="w-5 h-5 text-blue-600" />
            <h2 className="font-bold text-sm text-slate-900">Alcance Fase 1</h2>
            <p className="text-xs text-slate-600">
              <CheckCircle2 className="w-3.5 h-3.5 inline text-emerald-600 mr-1" />
              Sin Markets, sin Banking, sin Papers, P2P ni Trading; solo Oil &amp; Gas físico en Fase 1B.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
};

export default PublicPreviewPage;
