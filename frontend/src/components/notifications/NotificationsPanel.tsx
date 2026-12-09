import React from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  Bell,
  CheckCheck,
  FileText,
  HelpCircle,
  ShieldCheck,
  TrendingUp,
  X,
} from "lucide-react";
import { NotificationItem, useNotifications } from "../../context/NotificationsContext";
import { useLanguage } from "../../context/LanguageContext";

interface NotificationsPanelProps {
  open: boolean;
  darkMode: boolean;
  onClose: () => void;
  onNavigateSection: (section: string) => void;
}

const VALID_SECTIONS = new Set([
  "Home",
  "Dashboards",
  "News",
  "Market Price",
  "Due Diligence",
  "Transactions",
  "P2P",
  "Trading",
  "Certificate of Analysis",
  "Portfolio",
  "Support",
  "Releases",
]);

function getCategoryMeta(category: string, darkMode: boolean) {
  const cat = (category || "SYSTEM").toUpperCase();
  if (cat === "KYC") {
    return {
      Icon: ShieldCheck,
      badgeClass: darkMode ? "bg-emerald-500/15 text-emerald-300" : "bg-emerald-50 text-emerald-700",
    };
  }
  if (cat === "PRICE_ALERT" || cat === "TRADE") {
    return {
      Icon: TrendingUp,
      badgeClass: darkMode ? "bg-amber-500/15 text-amber-300" : "bg-amber-50 text-amber-700",
    };
  }
  if (cat === "BILLING") {
    return {
      Icon: FileText,
      badgeClass: darkMode ? "bg-blue-500/15 text-blue-300" : "bg-blue-50 text-blue-700",
    };
  }
  if (cat === "SUPPORT") {
    return {
      Icon: HelpCircle,
      badgeClass: darkMode ? "bg-purple-500/15 text-purple-300" : "bg-purple-50 text-purple-700",
    };
  }
  return {
    Icon: Activity,
    badgeClass: darkMode ? "bg-red-500/15 text-red-300" : "bg-red-50 text-red-600",
  };
}

export const NotificationsPanel: React.FC<NotificationsPanelProps> = ({
  open,
  darkMode,
  onClose,
  onNavigateSection,
}) => {
  const { items, unreadCount, markRead, remove, markAllRead } = useNotifications();
  const { lang } = useLanguage();
  const isEn = lang === "en";

  const localizeItem = (n: NotificationItem): { title: string; message: string; categoryLabel: string } => {
    const code = (n.title || "").trim();
    const cat = (n.category || "SYSTEM").toUpperCase();

    const catMap: Record<string, { es: string; en: string }> = {
      SYSTEM: { es: "Sistema HSO", en: "HSO System" },
      KYC: { es: "Cumplimiento KYC", en: "KYC Compliance" },
      BILLING: { es: "Facturación ERP", en: "ERP Billing" },
      SUPPORT: { es: "Soporte Desk", en: "Desk Support" },
      PRICE_ALERT: { es: "Alerta Market", en: "Market Alert" },
      TRADE: { es: "Operaciones", en: "Operations" },
    };
    const categoryLabel = (catMap[cat] || catMap.SYSTEM)[isEn ? "en" : "es"];

    if (code === "ACCOUNT_ACTIVATED") {
      return {
        title: isEn ? "Account Verified" : "Cuenta Verificada",
        message: isEn
          ? "Confirmed via info@hsotrading.com. Ready for live Market Price & telemetry."
          : "Confirmada vía info@hsotrading.com. Lista para Market Price y telemetría en vivo.",
        categoryLabel,
      };
    }
    if (code === "KYC_SUBMITTED") {
      return {
        title: isEn ? "KYC Dossier Submitted" : "Expediente KYC Recibido",
        message: isEn
          ? "Your identity dossier was received and queued for institutional compliance review."
          : "Tu expediente de identidad fue recibido y enviado a revisión institucional.",
        categoryLabel,
      };
    }
    if (code.startsWith("KYC_GATE_")) {
      const gate = code.replace("KYC_GATE_", "");
      return {
        title: isEn ? `Compliance Gate ${gate}` : `Compuerta KYC ${gate}`,
        message: isEn
          ? `Your counterparty compliance level transitioned to gate ${gate}.`
          : `Tu nivel de cumplimiento como contraparte cambió a compuerta ${gate}.`,
        categoryLabel,
      };
    }
    if (code === "SUPPORT_TICKET_CREATED") {
      return {
        title: isEn ? "Support Ticket Registered" : "Ticket de Soporte Registrado",
        message: n.message,
        categoryLabel,
      };
    }
    return {
      title: n.title,
      message: n.message,
      categoryLabel,
    };
  };

  const formatTimestamp = (iso: string) => {
    try {
      const d = new Date(iso);
      return d.toLocaleString(isEn ? "en-US" : "es-ES", {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return iso;
    }
  };

  const panelNode = (
    <AnimatePresence>
      {open && (
        <>
          <div className="fixed inset-0 z-[74]" onClick={onClose} aria-hidden="true" />
          <motion.div
            initial={{ opacity: 0, x: 18, scale: 0.98 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 18, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 320, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            className={`fixed right-4 top-16 md:top-[68px] w-80 sm:w-96 rounded-2xl border shadow-2xl z-[75] overflow-hidden ${
              darkMode
                ? "bg-gray-900 border-gray-700 text-gray-100 shadow-black/50"
                : "bg-white border-slate-200 text-gray-900 shadow-slate-900/15"
            }`}
          >
          {/* Header */}
          <div
            className={`px-4 py-3.5 border-b flex items-center justify-between ${
              darkMode ? "border-gray-800 bg-gray-900/95" : "border-slate-100 bg-slate-50/70"
            }`}
          >
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-red-600/12 text-red-600 flex items-center justify-center">
                <Bell className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold leading-none">
                  {isEn ? "Notifications" : "Notificaciones"}
                </h3>
                <span className={`text-[11px] ${darkMode ? "text-gray-400" : "text-slate-500"}`}>
                  {unreadCount > 0
                    ? isEn
                      ? `${unreadCount} unread`
                      : `${unreadCount} sin leer`
                    : isEn
                    ? "All caught up"
                    : "Todo al día"}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllRead}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                    darkMode
                      ? "bg-gray-800 text-emerald-400 hover:bg-gray-700"
                      : "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                  }`}
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>{isEn ? "Mark all read" : "Marcar leídas"}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label={isEn ? "Close notifications" : "Cerrar notificaciones"}
                className={`p-1.5 rounded-lg cursor-pointer transition-colors ${
                  darkMode ? "text-gray-400 hover:bg-gray-800 hover:text-white" : "text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* List */}
          <div className="max-h-96 overflow-y-auto divide-y divide-slate-100 dark:divide-gray-800 pagination-thin-scroll">
            {items.length === 0 ? (
              <div className={`py-10 px-4 text-center text-xs ${darkMode ? "text-gray-400" : "text-slate-500"}`}>
                {isEn
                  ? "No notifications yet. Account, KYC, billing and support events will appear here."
                  : "Aún no tienes notificaciones. Los eventos de cuenta, KYC, facturación y soporte aparecerán aquí."}
              </div>
            ) : (
              items.map((n) => {
                const { title, message, categoryLabel } = localizeItem(n);
                const { Icon, badgeClass } = getCategoryMeta(n.category, darkMode);

                const handleOpen = () => {
                  markRead(n.id);
                  if (n.openUrl && VALID_SECTIONS.has(n.openUrl)) {
                    onNavigateSection(n.openUrl);
                    onClose();
                  }
                };

                return (
                  <div
                    key={n.id}
                    onClick={handleOpen}
                    className={`relative px-4 py-3.5 transition-colors cursor-pointer ${
                      !n.read
                        ? darkMode
                          ? "bg-red-950/20 hover:bg-gray-800/80"
                          : "bg-red-50/40 hover:bg-slate-50"
                        : darkMode
                        ? "hover:bg-gray-800/60"
                        : "hover:bg-slate-50"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        remove(n.id);
                      }}
                      title={isEn ? "Delete notification" : "Eliminar notificación"}
                      className={`absolute top-2.5 right-2.5 p-1 rounded-md cursor-pointer transition-colors ${
                        darkMode
                          ? "text-gray-500 hover:bg-gray-700 hover:text-gray-200"
                          : "text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                      }`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>

                    <div className="flex items-start gap-3 pr-5">
                      <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${badgeClass}`}>
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          {!n.read && <span className="w-2 h-2 rounded-full bg-red-600 shrink-0" />}
                          <p className="text-xs font-bold truncate">{title}</p>
                        </div>
                        <p className={`text-xs mt-1 leading-relaxed ${darkMode ? "text-gray-300" : "text-slate-600"}`}>
                          {message}
                        </p>
                        <div className="flex items-center justify-between gap-2 mt-2">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-red-600 dark:text-red-400">
                            {categoryLabel}
                          </span>
                          <span className={`text-[10px] tabular-nums ${darkMode ? "text-gray-500" : "text-slate-400"}`}>
                            {formatTimestamp(n.createdAt)}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Footer */}
          <div
            className={`px-4 py-2.5 border-t flex items-center justify-between text-[11px] ${
              darkMode ? "border-gray-800 bg-gray-900/95 text-gray-400" : "border-slate-100 bg-slate-50/70 text-slate-500"
            }`}
          >
            <span>info@hsotrading.com</span>
            <button
              type="button"
              onClick={() => {
                onNavigateSection("Transactions");
                onClose();
              }}
              className="font-bold text-red-600 dark:text-red-400 hover:underline cursor-pointer"
            >
              {isEn ? "View Transactions" : "Ver Transacciones"}
            </button>
          </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );

  if (typeof document !== "undefined") {
    return createPortal(panelNode, document.body);
  }
  return panelNode;
};

export default NotificationsPanel;
