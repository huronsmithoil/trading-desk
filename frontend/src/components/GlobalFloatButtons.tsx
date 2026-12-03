import React, { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import toast from "react-hot-toast";
import { Headphones, MessageCircle, Phone, Send, Star, X } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { extractApiError } from "../services/httpClient";
import { supportCrmApi, TicketCategory } from "../services/supportCrmApi";

type QuickMode = "support" | "feedback" | "crm";

const GlobalFloatButtons: React.FC = () => {
  const { user, isAuthenticated } = useAuth();
  const { darkMode } = useTheme();

  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<QuickMode>(isAuthenticated ? "support" : "crm");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState("");
  const [category, setCategory] = useState<TicketCategory>("question");
  const [rating, setRating] = useState<number>(5);
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const openModal = () => {
    setMode(isAuthenticated ? "support" : "crm");
    if (user) {
      setName([user.first_name, user.last_name].filter(Boolean).join(" ").trim() || user.email.split("@")[0]);
      setEmail(user.email);
      setCompany(user.company || "");
    }
    setOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    const contextUrl = typeof window !== "undefined" ? window.location.href : undefined;
    try {
      if (mode === "support" && isAuthenticated) {
        const res = await supportCrmApi.createTicket({
          subject: subject.trim() || "Soporte Rápido Desk",
          category,
          priority: "1",
          message: message.trim(),
          context_url: contextUrl,
        });
        toast.success(`Ticket #${res.ticket_ref} creado en ${res.team}`);
      } else if (mode === "feedback") {
        const res = await supportCrmApi.submitFeedback({
          feedback_type: "suggestion",
          subject: subject.trim() || "Quick Feedback",
          message: message.trim(),
          rating,
          context_url: contextUrl,
          full_name: name.trim() || undefined,
          email: email.trim() || undefined,
          company: company.trim() || undefined,
        });
        toast.success(`Feedback registrado (#${res.ticket_ref})`);
      } else {
        const res = await supportCrmApi.submitCrmContact({
          full_name: name.trim() || "Visitante HSO Trading",
          email: email.trim(),
          company: company.trim() || undefined,
          counterparty_role: "buyer",
          subject: subject.trim() || "Consulta Comercial HSO Trading",
          message: message.trim(),
          context_url: contextUrl,
        });
        toast.success(`Consulta #${res.lead_id} enviada al CRM de HSO Trading`);
      }
      setSubject("");
      setMessage("");
      setOpen(false);
    } catch (err) {
      toast.error(extractApiError(err, "No se pudo enviar tu solicitud."));
    } finally {
      setSubmitting(false);
    }
  };

  const inputCls = `w-full px-3 py-2 text-xs rounded-xl border focus:outline-none focus:ring-2 focus:ring-red-500/40 ${
    darkMode
      ? "bg-gray-900 border-gray-700 text-gray-100 placeholder:text-gray-500"
      : "bg-slate-50 border-slate-200 text-gray-900 placeholder:text-gray-400"
  }`;

  return (
    <>
      <div className="fixed bottom-5 right-5 flex flex-col items-end gap-3 z-[9990]" aria-label="Quick Contact Actions">
        <button
          type="button"
          onClick={openModal}
          aria-label="Soporte, Feedback y Contacto HSO Trading"
          title="Soporte, Feedback y Contacto CRM"
          className="w-12 h-12 rounded-full bg-red-600 hover:bg-red-700 text-white shadow-lg flex items-center justify-center transition-transform hover:scale-105 cursor-pointer"
        >
          <Headphones className="w-5 h-5" />
        </button>

        <a
          href="https://wa.me/+16625055091"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Chat WhatsApp"
          title="Chat WhatsApp"
          className="hso-floating-circle hso-type-whatsapp"
        >
          <MessageCircle className="w-6 h-6 text-white" />
        </a>

        <a
          href="tel:+18669545938"
          aria-label="Llamar +1 (866) 954-5938"
          title="+1 (866) 954-5938"
          className="hso-floating-circle hso-type-phone"
        >
          <Phone className="w-6 h-6 text-white" />
        </a>
      </div>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[9999] flex items-end sm:items-center justify-center sm:justify-end p-4 sm:p-6"
          >
            <div className="absolute inset-0 bg-black/40 backdrop-blur-xs" onClick={() => setOpen(false)} />
            <motion.div
              initial={{ opacity: 0, y: 18, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 14, scale: 0.96 }}
              transition={{ duration: 0.18 }}
              className={`relative z-10 w-full max-w-sm rounded-2xl border p-5 shadow-2xl ${
                darkMode ? "bg-gray-800 border-gray-700 text-gray-100" : "bg-white border-slate-200 text-gray-900"
              }`}
            >
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h3 className="text-sm font-bold">HSO Trading — Asistencia Directa</h3>
                  <p className="text-[11px] text-gray-400">Conectado en vivo con Odoo 19 CRM &amp; Helpdesk</p>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-500/10 mb-3 text-[11px] font-bold">
                {isAuthenticated && (
                  <button
                    type="button"
                    onClick={() => setMode("support")}
                    className={`py-1.5 rounded-lg cursor-pointer ${
                      mode === "support" ? "bg-red-600 text-white" : ""
                    }`}
                  >
                    Soporte
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setMode("feedback")}
                  className={`py-1.5 rounded-lg cursor-pointer ${
                    mode === "feedback" ? "bg-red-600 text-white" : ""
                  } ${!isAuthenticated ? "col-span-1" : ""}`}
                >
                  Feedback
                </button>
                <button
                  type="button"
                  onClick={() => setMode("crm")}
                  className={`py-1.5 rounded-lg cursor-pointer ${
                    mode === "crm" ? "bg-red-600 text-white" : ""
                  } ${!isAuthenticated ? "col-span-2" : ""}`}
                >
                  Contacto CRM
                </button>
              </div>

              <form onSubmit={handleSubmit} className="space-y-2.5">
                {!isAuthenticated && (
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Nombre *"
                      className={inputCls}
                    />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Email *"
                      className={inputCls}
                    />
                  </div>
                )}

                {mode === "support" && isAuthenticated && (
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as TicketCategory)}
                    className={inputCls}
                  >
                    <option value="question">Consulta Operativa</option>
                    <option value="technical">Soporte Técnico</option>
                    <option value="kyc">KYC / Compuertas</option>
                    <option value="complaint">Incidencia</option>
                  </select>
                )}

                {mode === "feedback" && (
                  <div className="flex items-center gap-1 py-0.5">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setRating(n)}
                        className="p-0.5 cursor-pointer"
                      >
                        <Star
                          className={`w-4 h-4 ${
                            n <= rating ? "fill-amber-400 text-amber-400" : "text-gray-400"
                          }`}
                        />
                      </button>
                    ))}
                    <span className="text-[11px] font-semibold ml-1">{rating}/5</span>
                  </div>
                )}

                <input
                  type="text"
                  required
                  minLength={3}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Asunto *"
                  className={inputCls}
                />

                <textarea
                  required
                  minLength={4}
                  rows={3}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Escribe tu mensaje..."
                  className={inputCls}
                />

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2 px-4 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{submitting ? "Enviando..." : "Enviar a HSO Trading"}</span>
                </button>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};

export default GlobalFloatButtons;
