import React, { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import toast from "react-hot-toast";
import {
  Briefcase,
  CheckCircle2,
  Clock,
  Headphones,
  MessageSquare,
  RefreshCw,
  Send,
  Star,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { useTheme } from "../../context/ThemeContext";
import { useLanguage } from "../../context/LanguageContext";
import { extractApiError } from "../../services/httpClient";
import {
  CounterpartyRole,
  FeedbackKind,
  SupportTicketItem,
  TicketCategory,
  TicketPriority,
  supportCrmApi,
} from "../../services/supportCrmApi";

type ActiveTab = "tickets" | "feedback" | "crm";

const SupportCrmPanel: React.FC = () => {
  const { user, refreshProfile } = useAuth();
  const { darkMode } = useTheme();
  const { lang } = useLanguage();
  const isEn = lang === "en";

  const [tab, setTab] = useState<ActiveTab>("tickets");

  // Ticket form state
  const [tkSubject, setTkSubject] = useState("");
  const [tkCategory, setTkCategory] = useState<TicketCategory>("question");
  const [tkPriority, setTkPriority] = useState<TicketPriority>("1");
  const [tkMessage, setTkMessage] = useState("");
  const [tkSubmitting, setTkSubmitting] = useState(false);

  // Ticket list state
  const [tickets, setTickets] = useState<SupportTicketItem[]>([]);
  const [ticketsLoading, setTicketsLoading] = useState(true);
  const [odooConnected, setOdooConnected] = useState(true);

  // Feedback form state
  const [fbType, setFbType] = useState<FeedbackKind>("suggestion");
  const [fbSurvey, setFbSurvey] = useState("Chart Experience");
  const [fbRating, setFbRating] = useState<number>(5);
  const [fbMessage, setFbMessage] = useState("");
  const [fbSubmitting, setFbSubmitting] = useState(false);

  // CRM Contact form state
  const defaultFullName =
    [user?.first_name, user?.last_name].filter(Boolean).join(" ").trim() ||
    user?.email?.split("@")[0] ||
    "";
  const [crmName, setCrmName] = useState(defaultFullName);
  const [crmEmail, setCrmEmail] = useState(user?.email || "");
  const [crmCompany, setCrmCompany] = useState(user?.company || "");
  const [crmPhone, setCrmPhone] = useState(user?.phone || "");
  const [crmRole, setCrmRole] = useState<CounterpartyRole>("buyer");
  const [crmSubject, setCrmSubject] = useState("");
  const [crmMessage, setCrmMessage] = useState("");
  const [crmSubmitting, setCrmSubmitting] = useState(false);

  const loadTickets = useCallback(async () => {
    setTicketsLoading(true);
    try {
      const res = await supportCrmApi.listMyTickets(25);
      setTickets(res.items);
      setOdooConnected(res.odoo_connected);
    } catch (err) {
      toast.error(
        extractApiError(err, isEn ? "Could not load your support tickets." : "No se pudieron cargar tus tickets de soporte.")
      );
    } finally {
      setTicketsLoading(false);
    }
  }, [isEn]);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tkSubject.trim() || !tkMessage.trim()) return;
    setTkSubmitting(true);
    try {
      const res = await supportCrmApi.createTicket({
        subject: tkSubject.trim(),
        category: tkCategory,
        priority: tkPriority,
        message: tkMessage.trim(),
        context_url: typeof window !== "undefined" ? window.location.href : undefined,
      });
      toast.success(isEn ? `Ticket #${res.ticket_ref} created in ${res.team}` : `Ticket #${res.ticket_ref} registrado en ${res.team}`);
      setTkSubject("");
      setTkMessage("");
      await Promise.all([loadTickets(), refreshProfile()]);
    } catch (err) {
      toast.error(
        extractApiError(err, isEn ? "Failed to create HSO Trading Helpdesk ticket." : "Error al crear el ticket en HSO Trading Helpdesk.")
      );
    } finally {
      setTkSubmitting(false);
    }
  };

  const handleSubmitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fbMessage.trim()) return;
    setFbSubmitting(true);
    try {
      const res = await supportCrmApi.submitFeedback({
        feedback_type: fbType,
        subject: fbSurvey,
        message: fbMessage.trim(),
        rating: fbRating,
        context_url: typeof window !== "undefined" ? window.location.href : undefined,
      });
      toast.success(isEn ? `Thank you for your feedback (Ref #${res.ticket_ref})` : `Gracias por tu feedback (Ref #${res.ticket_ref})`);
      setFbMessage("");
      await loadTickets();
    } catch (err) {
      toast.error(extractApiError(err, isEn ? "Error submitting feedback." : "Error al enviar feedback."));
    } finally {
      setFbSubmitting(false);
    }
  };

  const handleSubmitCrm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!crmName.trim() || !crmEmail.trim() || !crmSubject.trim() || !crmMessage.trim()) return;
    setCrmSubmitting(true);
    try {
      const res = await supportCrmApi.submitCrmContact({
        full_name: crmName.trim(),
        email: crmEmail.trim(),
        company: crmCompany.trim() || undefined,
        phone: crmPhone.trim() || undefined,
        counterparty_role: crmRole,
        subject: crmSubject.trim(),
        message: crmMessage.trim(),
        context_url: typeof window !== "undefined" ? window.location.href : undefined,
      });
      toast.success(
        isEn
          ? `Commercial inquiry #${res.lead_id} sent to HSO Trading team.`
          : `Solicitud comercial #${res.lead_id} enviada al equipo HSO Trading.`
      );
      setCrmSubject("");
      setCrmMessage("");
      await refreshProfile();
    } catch (err) {
      toast.error(
        extractApiError(err, isEn ? "Error registering CRM inquiry." : "Error al registrar consulta comercial en CRM.")
      );
    } finally {
      setCrmSubmitting(false);
    }
  };

  const inputClass = `w-full px-3.5 py-2.5 text-sm rounded-xl border focus:outline-none focus:ring-2 focus:ring-red-500/40 transition-colors ${
    darkMode
      ? "bg-gray-900/70 border-gray-700 text-gray-100 placeholder:text-gray-500"
      : "bg-slate-50 border-slate-200 text-gray-900 placeholder:text-gray-400"
  }`;

  const cardClass = `rounded-2xl border p-6 shadow-[0_4px_20px_rgba(0,0,0,0.04)] ${
    darkMode ? "bg-gray-800 border-gray-700 text-gray-100" : "bg-white border-[#EAECEF] text-[#0D1D3A]"
  }`;

  const stageBadgeClass = (stage: string) => {
    const s = stage.toLowerCase();
    if (s.includes("solv") || s.includes("done") || s.includes("resuel")) {
      return "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300";
    }
    if (s.includes("progress") || s.includes("hold")) {
      return "bg-amber-500/15 text-amber-600 dark:text-amber-300";
    }
    if (s.includes("cancel")) {
      return "bg-slate-500/15 text-slate-500 dark:text-slate-400";
    }
    return "bg-blue-500/15 text-blue-600 dark:text-blue-300";
  };

  return (
    <div className="space-y-6">
      {/* Header & Tab Switcher */}
      <div className={cardClass}>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg sm:text-xl font-bold">
                {isEn
                  ? "HSO Trading — Support, Feedback & Commercial Desk"
                  : "HSO Trading — Centro de Soporte, Feedback y Mesa Comercial"}
              </h2>
              <span
                className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                  odooConnected
                    ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300"
                    : "bg-amber-500/15 text-amber-600 dark:text-amber-300"
                }`}
              >
                {odooConnected
                  ? isEn
                    ? "Connected to Odoo 19"
                    : "Conectado a Odoo 19"
                  : isEn
                  ? "Offline Mode"
                  : "Modo Offline"}
              </span>
            </div>
            <p className={`text-xs sm:text-sm mt-1 ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
              {isEn ? (
                <>
                  Technical tickets route directly to <strong>External Support</strong>, suggestions to{" "}
                  <strong>Customer Care</strong> and commercial inquiries to our <strong>CRM</strong> pipeline cleanly.
                </>
              ) : (
                <>
                  Tus tickets técnicos van directo a <strong>External Support</strong>, tus sugerencias a{" "}
                  <strong>Customer Care</strong> y tus requerimientos comerciales al pipeline <strong>CRM</strong> sin duplicados.
                </>
              )}
            </p>
          </div>

          <div
            className={`inline-flex p-1 rounded-xl border self-start ${
              darkMode ? "bg-gray-900/70 border-gray-700" : "bg-slate-100 border-slate-200/80"
            }`}
          >
            {[
              { id: "tickets" as ActiveTab, label: isEn ? "Technical Support" : "Soporte Técnico", Icon: Headphones },
              { id: "feedback" as ActiveTab, label: "Feedback", Icon: MessageSquare },
              { id: "crm" as ActiveTab, label: isEn ? "Commercial Inquiry (CRM)" : "Contacto Comercial (CRM)", Icon: Briefcase },
            ].map(({ id, label, Icon }) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id)}
                  className={`relative flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    active
                      ? "text-white"
                      : darkMode
                      ? "text-gray-300 hover:text-white"
                      : "text-[#646E82] hover:text-[#0D1D3A]"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="support-crm-tab-pill"
                      transition={{ type: "spring", stiffness: 420, damping: 34 }}
                      className="absolute inset-0 rounded-lg bg-red-600"
                    />
                  )}
                  <Icon className="w-3.5 h-3.5 relative z-10" />
                  <span className="relative z-10">{label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* TAB 1: SOPORTE TÉCNICO + MIS TICKETS EN VIVO */}
      {tab === "tickets" && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <form onSubmit={handleCreateTicket} className={`xl:col-span-5 space-y-4 ${cardClass}`}>
            <div>
              <h3 className="text-base font-bold">
                {isEn ? "Create Ticket in External Support" : "Crear Ticket en External Support"}
              </h3>
              <p className={`text-xs mt-0.5 ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                {isEn ? "Automatically linked to your account" : "Vinculado automáticamente a tu cuenta"}{" "}
                <strong>{user?.email}</strong>
                {user?.odoo_partner_id ? ` (Partner #${user.odoo_partner_id})` : ""}.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">{isEn ? "Category" : "Categoría"}</label>
                <select
                  value={tkCategory}
                  onChange={(e) => setTkCategory(e.target.value as TicketCategory)}
                  className={inputClass}
                >
                  <option value="question">{isEn ? "Operational Inquiry" : "Consulta Operativa"}</option>
                  <option value="technical">{isEn ? "Technical / Data Support" : "Soporte Técnico / Datos"}</option>
                  <option value="kyc">{isEn ? "KYC / Onboarding (G0-G7)" : "KYC / Onboarding (G0-G7)"}</option>
                  <option value="complaint">{isEn ? "Incident / Claim" : "Incidencia / Reclamo"}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">{isEn ? "Priority" : "Prioridad"}</label>
                <select
                  value={tkPriority}
                  onChange={(e) => setTkPriority(e.target.value as TicketPriority)}
                  className={inputClass}
                >
                  <option value="0">{isEn ? "Low" : "Baja"}</option>
                  <option value="1">{isEn ? "Normal" : "Normal"}</option>
                  <option value="2">{isEn ? "High" : "Alta"}</option>
                  <option value="3">{isEn ? "Urgent" : "Urgente"}</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">{isEn ? "Subject *" : "Asunto *"}</label>
              <input
                type="text"
                required
                minLength={3}
                maxLength={160}
                value={tkSubject}
                onChange={(e) => setTkSubject(e.target.value)}
                placeholder={
                  isEn
                    ? "e.g. Question about WTI Cushing specs or KYC status"
                    : "Ej. Consulta sobre especificación WTI Cushing o estado KYC"
                }
                className={inputClass}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">
                {isEn ? "Detailed Description *" : "Descripción detallada *"}
              </label>
              <textarea
                required
                minLength={5}
                maxLength={4000}
                rows={4}
                value={tkMessage}
                onChange={(e) => setTkMessage(e.target.value)}
                placeholder={
                  isEn
                    ? "Describe your inquiry or issue for the HSO Trading support desk..."
                    : "Describe tu consulta o incidencia para el equipo de soporte de HSO Trading..."
                }
                className={inputClass}
              />
            </div>

            <button
              type="submit"
              disabled={tkSubmitting}
              className="w-full py-2.5 px-4 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span>
                {tkSubmitting
                  ? isEn
                    ? "Sending to Odoo Helpdesk..."
                    : "Enviando a Odoo Helpdesk..."
                  : isEn
                  ? "Submit Support Ticket"
                  : "Enviar Ticket de Soporte"}
              </span>
            </button>
          </form>

          {/* Live Ticket History */}
          <div className={`xl:col-span-7 flex flex-col ${cardClass}`}>
            <div className="flex items-center justify-between gap-2 mb-4">
              <div>
                <h3 className="text-base font-bold">
                  {isEn ? `My Live Tickets (${tickets.length})` : `Mis Tickets en Tiempo Real (${tickets.length})`}
                </h3>
                <p className={`text-xs ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                  {isEn
                    ? "Status synchronized directly with Odoo 19 Helpdesk"
                    : "Estado sincronizado directamente desde Odoo 19 Helpdesk"}
                </p>
              </div>
              <button
                type="button"
                onClick={loadTickets}
                disabled={ticketsLoading}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                  darkMode
                    ? "border-gray-700 text-gray-200 hover:bg-gray-700"
                    : "border-slate-200 text-gray-700 hover:bg-slate-50"
                }`}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${ticketsLoading ? "animate-spin" : ""}`} />
                <span>{isEn ? "Refresh" : "Actualizar"}</span>
              </button>
            </div>

            {ticketsLoading ? (
              <div className="space-y-3">
                {[0, 1, 2].map((idx) => (
                  <div key={idx} className="h-20 w-full rounded-xl hso-skeleton" />
                ))}
              </div>
            ) : tickets.length === 0 ? (
              <div
                className={`flex-1 min-h-[220px] rounded-xl border border-dashed flex flex-col items-center justify-center p-6 text-center ${
                  darkMode ? "border-gray-700 text-gray-400" : "border-slate-200 text-[#646E82]"
                }`}
              >
                <CheckCircle2 className="w-8 h-8 text-emerald-500 mb-2 opacity-80" />
                <p className="text-sm font-semibold">
                  {isEn ? "You have no open tickets right now" : "No tienes tickets abiertos actualmente"}
                </p>
                <p className="text-xs mt-1">
                  {isEn
                    ? "Any technical inquiry or feedback submitted will appear here with its official reference number."
                    : "Cualquier solicitud técnica o feedback que envíes aparecerá aquí con su número de referencia oficial."}
                </p>
              </div>
            ) : (
              <div className="space-y-3 max-h-[430px] overflow-y-auto pr-1 pagination-thin-scroll">
                {tickets.map((t) => (
                  <div
                    key={t.ticket_id}
                    className={`p-4 rounded-xl border transition-colors ${
                      darkMode ? "bg-gray-900/50 border-gray-700/80" : "bg-slate-50/70 border-slate-200/80"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono font-bold text-red-600 dark:text-red-400">
                          #{t.ticket_ref}
                        </span>
                        <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-slate-500/10">
                          {t.team}
                        </span>
                      </div>
                      <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${stageBadgeClass(t.stage)}`}>
                        {t.stage}
                      </span>
                    </div>
                    <p className="text-sm font-bold mt-1.5">{t.name}</p>
                    {t.question_preview && (
                      <p className={`text-xs mt-1 line-clamp-2 ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                        {t.question_preview}
                      </p>
                    )}
                    <div className="flex items-center gap-3 mt-2 text-[11px] text-gray-400">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {t.created_at || (isEn ? "Recent" : "Reciente")}
                      </span>
                      <span className="uppercase font-semibold">{t.category}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: FEEDBACK */}
      {tab === "feedback" && (
        <form onSubmit={handleSubmitFeedback} className={`max-w-2xl space-y-4 ${cardClass}`}>
          <div>
            <h3 className="text-base font-bold">
              {isEn ? "Platform Feedback — Customer Care" : "Feedback de Plataforma — Customer Care"}
            </h3>
            <p className={`text-xs mt-0.5 ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
              {isEn
                ? "Your comments help improve chart clarity, FuelTrack quoting speed and HSO Trading workflows."
                : "Tus comentarios ayudan a mejorar la experiencia de gráficos, velocidad FuelTrack y flujos operativos de HSO Trading."}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">{isEn ? "Feedback Type" : "Tipo de comentario"}</label>
              <select
                value={fbType}
                onChange={(e) => setFbType(e.target.value as FeedbackKind)}
                className={inputClass}
              >
                <option value="suggestion">{isEn ? "Improvement Suggestion" : "Sugerencia de mejora"}</option>
                <option value="question">{isEn ? "Usability Question" : "Duda de usabilidad"}</option>
                <option value="complaint">{isEn ? "Friction Report" : "Reporte de fricción"}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">{isEn ? "Evaluated Module" : "Módulo evaluado"}</label>
              <select
                value={fbSurvey}
                onChange={(e) => setFbSurvey(e.target.value)}
                className={inputClass}
              >
                <option value="Chart Experience">{isEn ? "FuelTrack Chart Experience" : "Experiencia de Gráficos FuelTrack"}</option>
                <option value="First Impression">{isEn ? "General Desk Impression" : "Impresión General del Desk"}</option>
                <option value="Physical Oil & Gas">{isEn ? "Physical Oil & Gas Catalog" : "Catálogo Físico Oil & Gas"}</option>
                <option value="KYC & Onboarding">{isEn ? "KYC / Onboarding Flow" : "Proceso KYC / Onboarding"}</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1.5">
              {isEn ? "Rating (1 to 5 stars)" : "Calificación (1 a 5 estrellas)"}
            </label>
            <div className="flex items-center gap-2">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setFbRating(n)}
                  className="p-1.5 rounded-lg hover:scale-110 transition-transform cursor-pointer"
                  aria-label={`${n} ${isEn ? "stars" : "estrellas"}`}
                >
                  <Star
                    className={`w-6 h-6 ${
                      n <= fbRating ? "fill-amber-400 text-amber-400" : "text-gray-400"
                    }`}
                  />
                </button>
              ))}
              <span className="text-xs font-bold ml-1">{fbRating}/5</span>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">{isEn ? "Your comments *" : "Tus comentarios *"}</label>
            <textarea
              required
              minLength={3}
              maxLength={3000}
              rows={4}
              value={fbMessage}
              onChange={(e) => setFbMessage(e.target.value)}
              placeholder={
                isEn
                  ? "Tell us about FuelTrack quoting speed, charts, or workspace tools..."
                  : "Cuéntanos qué te parece la velocidad de cotizaciones FuelTrack, gráficos o herramientas..."
              }
              className={inputClass}
            />
          </div>

          <button
            type="submit"
            disabled={fbSubmitting}
            className="py-2.5 px-6 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            <span>
              {fbSubmitting
                ? isEn
                  ? "Sending..."
                  : "Enviando..."
                : isEn
                ? "Submit Feedback"
                : "Enviar Feedback"}
            </span>
          </button>
        </form>
      )}

      {/* TAB 3: CONTACTO COMERCIAL CRM */}
      {tab === "crm" && (
        <form onSubmit={handleSubmitCrm} className={`max-w-3xl space-y-4 ${cardClass}`}>
          <div>
            <h3 className="text-base font-bold">
              {isEn
                ? "Commercial Desk — Direct Request to HSO Trading CRM"
                : "Mesa Comercial — Solicitud Directa al CRM de HSO Trading"}
            </h3>
            <p className={`text-xs mt-0.5 ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
              {isEn ? (
                <>
                  Register a commercial inquiry or opportunity directly in Odoo 19 CRM (<strong>Trade Desk Form</strong>).
                </>
              ) : (
                <>
                  Registra una oportunidad o consulta comercial en el equipo <strong>Trade Desk Form</strong> de Odoo 19 CRM.
                </>
              )}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">{isEn ? "Full Name *" : "Nombre completo *"}</label>
              <input
                type="text"
                required
                value={crmName}
                onChange={(e) => setCrmName(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">{isEn ? "Corporate Email *" : "Correo corporativo *"}</label>
              <input
                type="email"
                required
                value={crmEmail}
                onChange={(e) => setCrmEmail(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">{isEn ? "Company" : "Empresa"}</label>
              <input
                type="text"
                value={crmCompany}
                onChange={(e) => setCrmCompany(e.target.value)}
                placeholder={isEn ? "Legal entity name" : "Razón social"}
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">{isEn ? "Phone" : "Teléfono"}</label>
              <input
                type="text"
                value={crmPhone}
                onChange={(e) => setCrmPhone(e.target.value)}
                placeholder="+1 ..."
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">{isEn ? "Counterparty Role" : "Rol en la operación"}</label>
              <select
                value={crmRole}
                onChange={(e) => setCrmRole(e.target.value as CounterpartyRole)}
                className={inputClass}
              >
                <option value="buyer">{isEn ? "Buyer / Offtaker" : "Comprador (Offtaker / Buyer)"}</option>
                <option value="seller">{isEn ? "Supplier / Producer (Seller)" : "Suministrador / Productor (Seller)"}</option>
                <option value="both">{isEn ? "Buyer & Seller" : "Comprador y Vendedor"}</option>
                <option value="broker">{isEn ? "Broker / Intermediary" : "Intermediario / Mandatario"}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">{isEn ? "Product / Subject *" : "Producto / Asunto *"}</label>
              <input
                type="text"
                required
                minLength={3}
                value={crmSubject}
                onChange={(e) => setCrmSubject(e.target.value)}
                placeholder={isEn ? "e.g. WTI / ULSD quote & Paper hedge" : "Ej. Cotización WTI / ULSD y cobertura Paper"}
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">
              {isEn ? "Commercial Requirement *" : "Requerimiento comercial *"}
            </label>
            <textarea
              required
              minLength={5}
              rows={4}
              value={crmMessage}
              onChange={(e) => setCrmMessage(e.target.value)}
              placeholder={
                isEn
                  ? "Specify estimated volume (BBL/MT), delivery port/hub, window & modality..."
                  : "Indica volumen estimado (BBL/MT), puerto/hub de entrega, ventana y modalidad..."
              }
              className={inputClass}
            />
          </div>

          <button
            type="submit"
            disabled={crmSubmitting}
            className="py-2.5 px-6 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            <span>
              {crmSubmitting
                ? isEn
                  ? "Registering in CRM..."
                  : "Registrando en CRM..."
                : isEn
                ? "Send to HSO Trading Desk"
                : "Enviar a Mesa Comercial HSO Trading"}
            </span>
          </button>
        </form>
      )}
    </div>
  );
};

export default SupportCrmPanel;
