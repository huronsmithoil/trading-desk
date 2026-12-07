import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  BarChart2,
  Bell,
  Briefcase,
  CheckSquare,
  ChevronDown,
  ChevronsLeft,
  ChevronsRight,
  DollarSign,
  FileText,
  GitBranch,
  Globe,
  HelpCircle,
  Home,
  LayoutGrid,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Repeat,
  Sun,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { useLanguage } from "../context/LanguageContext";
import { useNotifications } from "../context/NotificationsContext";
import NotificationsPanel from "../components/notifications/NotificationsPanel";

export type DashboardSectionKey =
  | "Home"
  | "Dashboards"
  | "News"
  | "Market Price"
  | "Transactions"
  | "P2P"
  | "Trading"
  | "Due Diligence"
  | "Certificate of Analysis"
  | "Portfolio"
  | "Support"
  | "Releases";

interface DashboardLayoutProps {
  activeSection: DashboardSectionKey;
  onSelectSection: (section: DashboardSectionKey) => void;
  children: React.ReactNode;
}

interface SidebarGroup {
  labelEs: string;
  labelEn: string;
  items: Array<{
    key: DashboardSectionKey;
    labelEs: string;
    labelEn: string;
    Icon: React.ElementType;
  }>;
}

const SIDEBAR_GROUPS: SidebarGroup[] = [
  {
    labelEs: "PRINCIPAL",
    labelEn: "MAIN",
    items: [
      { key: "Home", labelEs: "Inicio", labelEn: "Home", Icon: Home },
      { key: "Dashboards", labelEs: "Tableros", labelEn: "Dashboards", Icon: LayoutGrid },
      { key: "News", labelEs: "Noticias", labelEn: "News", Icon: FileText },
      { key: "Market Price", labelEs: "Market Price", labelEn: "Market Price", Icon: DollarSign },
    ],
  },
  {
    labelEs: "OPERACIONES",
    labelEn: "OPERATIONS",
    items: [
      { key: "Due Diligence", labelEs: "Due Diligence", labelEn: "Due Diligence", Icon: CheckSquare },
      { key: "Transactions", labelEs: "Transacciones", labelEn: "Transactions", Icon: Activity },
      { key: "P2P", labelEs: "P2P", labelEn: "P2P", Icon: Repeat },
      { key: "Trading", labelEs: "Trading", labelEn: "Trading", Icon: BarChart2 },
    ],
  },
  {
    labelEs: "HISTORIAL",
    labelEn: "HISTORY",
    items: [
      { key: "Certificate of Analysis", labelEs: "Certificado de Análisis", labelEn: "Certificate of Analysis", Icon: FileText },
      { key: "Portfolio", labelEs: "Portafolio", labelEn: "Portfolio", Icon: Briefcase },
    ],
  },
  {
    labelEs: "AYUDA",
    labelEn: "HELP",
    items: [
      { key: "Support", labelEs: "Soporte", labelEn: "Support", Icon: HelpCircle },
      { key: "Releases", labelEs: "Novedades", labelEn: "Releases", Icon: GitBranch },
    ],
  },
];

const DashboardLayout: React.FC<DashboardLayoutProps> = ({
  activeSection,
  onSelectSection,
  children,
}) => {
  const { darkMode, toggleDarkMode } = useTheme();
  const { user, logout } = useAuth();
  const { lang, setLang, toggleLang } = useLanguage();
  const { unreadCount, hasUnread } = useNotifications();
  const navigate = useNavigate();
  const isEn = lang === "en";

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [showNotifs, setShowNotifs] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);

  const userMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setShowUserMenu(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const firstName =
    (user?.first_name && user.first_name.trim()) ||
    user?.email?.split("@")[0] ||
    "Operator";
  const displayFirst = firstName.charAt(0).toUpperCase() + firstName.slice(1);
  const initial = displayFirst.charAt(0).toUpperCase();

  const renderNavContent = (isCompact: boolean, isDrawer = false) => (
    <div className="flex flex-col h-full">
      {/* Brand TitleSection matching Web-app-main-2-main */}
      <div
        className={`flex items-center justify-between px-4 py-3.5 border-b transition-colors duration-200 ${
          darkMode ? "border-gray-800 bg-[#101624]" : "border-slate-200/70 bg-white"
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <motion.div
            whileHover={{ scale: 1.06 }}
            transition={{ type: "spring", stiffness: 400, damping: 18 }}
            className="grid size-10 shrink-0 place-content-center rounded-xl"
          >
            <img src={`${import.meta.env.BASE_URL}Icon.png`} alt="HSO Trading" className="size-7 object-contain" />
          </motion.div>

          {!isCompact && (
            <motion.div
              initial={{ opacity: 0, x: -6 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.2 }}
              className="min-w-0"
            >
              <span
                className={`block text-base font-bold leading-tight truncate ${
                  darkMode ? "text-white" : "text-gray-800"
                }`}
              >
                HSO Trading
              </span>
              <span
                className={`block mt-0.5 text-[11px] font-semibold ${
                  darkMode ? "text-gray-300" : "text-gray-600"
                }`}
              >
                {isEn ? "Plan: Started" : "Plan: Inicial"}
              </span>
              <span className={`block text-[11px] font-medium ${darkMode ? "text-red-300" : "text-red-600"}`}>
                {isEn ? "Platform" : "Plataforma"}
              </span>
            </motion.div>
          )}
        </div>

        {isDrawer && (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 cursor-pointer"
            aria-label={isEn ? "Close navigation" : "Cerrar navegación"}
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Scrollable Navigation Groups */}
      <nav className="flex-1 overflow-y-auto overflow-x-hidden py-4 px-2.5 space-y-5 pagination-thin-scroll">
        {SIDEBAR_GROUPS.map((group) => {
          const groupTitle = isEn ? group.labelEn : group.labelEs;
          return (
          <div key={group.labelEn}>
            {!isCompact && (
              <div className="px-3 mb-1.5 text-[11px] font-bold uppercase tracking-widest text-red-500/85">
                {groupTitle}
              </div>
            )}
            <div className="space-y-0.5">
              {group.items.map(({ key, labelEs, labelEn, Icon }) => {
                const label = isEn ? labelEn : labelEs;
                const isActive = activeSection === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      onSelectSection(key);
                      if (isDrawer) setMobileOpen(false);
                    }}
                    title={isCompact ? label : undefined}
                    className={`relative w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors duration-150 cursor-pointer ${
                      isActive
                        ? darkMode
                          ? "text-white"
                          : "text-red-700 font-semibold"
                        : darkMode
                        ? "text-gray-300 hover:text-white hover:bg-gray-800/70"
                        : "text-gray-600 hover:text-gray-900 hover:bg-slate-100/80"
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId={isDrawer ? "sidebar-active-mobile" : "sidebar-active-pill"}
                        transition={{ type: "spring", stiffness: 420, damping: 34 }}
                        className={`absolute inset-0 rounded-xl -z-0 ${
                          darkMode ? "bg-[#991b1b]" : "bg-[#fee2e2]"
                        }`}
                      />
                    )}
                    <Icon
                      className={`relative z-10 w-4 h-4 shrink-0 ${
                        isActive
                          ? darkMode
                            ? "text-white"
                            : "text-red-600"
                          : darkMode
                          ? "text-gray-400"
                          : "text-gray-500"
                      }`}
                    />
                    {!isCompact && <span className="relative z-10 truncate">{label}</span>}
                  </button>
                );
              })}
            </div>
          </div>
          );
        })}
      </nav>

      {/* Bottom Hide / Expand Button matching Image 2 */}
      {!isDrawer && (
        <div className={`p-3 border-t ${darkMode ? "border-gray-800" : "border-slate-200/70"}`}>
          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            className={`w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
              darkMode
                ? "bg-gray-800/80 border-gray-700 text-gray-200 hover:bg-gray-700"
                : "bg-white border-slate-200 text-gray-700 hover:bg-slate-50 shadow-xs"
            }`}
          >
            {sidebarOpen ? (
              <>
                <ChevronsLeft className="w-4 h-4" />
                <span>{isEn ? "Hide" : "Ocultar"}</span>
              </>
            ) : (
              <ChevronsRight className="w-4 h-4" />
            )}
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div
      className={`min-h-screen flex transition-colors duration-200 ${
        darkMode ? "bg-gray-900 text-white" : "bg-slate-100 text-gray-900"
      }`}
    >
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden md:flex flex-col fixed top-0 left-0 h-screen z-20 transition-all duration-300 ${
          sidebarOpen ? "w-64" : "w-20"
        } ${darkMode ? "bg-gray-900 border-r border-gray-800" : "bg-white border-r border-gray-200/80"}`}
        style={{
          boxShadow: darkMode
            ? "0 8px 24px 0 rgba(0,0,0,0.45)"
            : "0 4px 24px 0 rgba(48, 25, 25, 0.08)",
        }}
      >
        {renderNavContent(!sidebarOpen, false)}
      </aside>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 md:hidden"
          >
            <div className="absolute inset-0 bg-black/40 backdrop-blur-xs" onClick={() => setMobileOpen(false)} />
            <motion.aside
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "spring", stiffness: 320, damping: 32 }}
              className={`relative w-72 h-full shadow-2xl ${darkMode ? "bg-gray-900" : "bg-white"}`}
            >
              {renderNavContent(false, true)}
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <div
        className={`flex-1 flex flex-col min-w-0 transition-all duration-300 ${
          sidebarOpen ? "md:ml-64" : "md:ml-20"
        }`}
      >
        {/* Top DashboardHeader matching Image 2 */}
        <header
          className={`sticky top-0 z-10 flex items-center justify-between py-3 px-4 md:px-10 border-b transition-colors duration-200 ${
            darkMode
              ? "bg-gray-800 text-white border-gray-700 shadow-md"
              : "bg-white text-gray-900 border-gray-200 shadow-xs"
          }`}
        >
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="md:hidden p-2 rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-gray-700 cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            <h1 className="text-xl md:text-2xl font-bold tracking-tight leading-tight">
              {(() => {
                for (const g of SIDEBAR_GROUPS) {
                  const found = g.items.find((it) => it.key === activeSection);
                  if (found) return isEn ? found.labelEn : found.labelEs;
                }
                return activeSection;
              })()}
            </h1>

            <div
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold tracking-wide border ${
                darkMode
                  ? "bg-red-500/10 text-red-300 border-red-500/25"
                  : "bg-red-50 text-red-600 border-red-200/90"
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
              <span>{isEn ? "Dashboard" : "Tablero"}</span>
            </div>
          </div>

          {/* Right Header Controls */}
          <div className="flex items-center gap-2 md:gap-3">
            {/* Direct ES | EN Switcher */}
            <div
              className={`inline-flex items-center p-0.5 rounded-full border text-[11px] font-extrabold ${
                darkMode ? "bg-gray-700/60 border-gray-600" : "bg-slate-100 border-slate-200"
              }`}
              title={isEn ? "Switch Language" : "Cambiar Idioma"}
            >
              <button
                type="button"
                onClick={() => setLang("es")}
                className={`px-2 py-1 rounded-full transition-colors cursor-pointer ${
                  lang === "es"
                    ? "bg-red-600 text-white"
                    : darkMode
                    ? "text-gray-300 hover:text-white"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                ES
              </button>
              <button
                type="button"
                onClick={() => setLang("en")}
                className={`px-2 py-1 rounded-full transition-colors cursor-pointer ${
                  lang === "en"
                    ? "bg-red-600 text-white"
                    : darkMode
                    ? "text-gray-300 hover:text-white"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                EN
              </button>
            </div>

            {/* Theme Toggle */}
            <motion.button
              type="button"
              whileTap={{ scale: 0.92, rotate: 15 }}
              onClick={toggleDarkMode}
              className={`w-9 h-9 rounded-full flex items-center justify-center border transition-colors cursor-pointer ${
                darkMode
                  ? "bg-gray-700/70 border-gray-600 text-amber-400 hover:bg-gray-700"
                  : "bg-slate-50 border-slate-200 text-red-600 hover:bg-slate-100"
              }`}
              aria-label={isEn ? "Toggle theme" : "Cambiar tema"}
              title={isEn ? "Toggle Light / Dark Mode" : "Alternar Modo Claro / Oscuro"}
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </motion.button>

            {/* Support / Feedback shortcut */}
            <button
              type="button"
              onClick={() => onSelectSection("Support")}
              className={`w-9 h-9 rounded-full flex items-center justify-center border transition-colors cursor-pointer ${
                darkMode
                  ? "bg-gray-700/70 border-gray-600 text-gray-200 hover:bg-gray-700"
                  : "bg-slate-50 border-slate-200 text-gray-600 hover:bg-slate-100"
              }`}
              title={isEn ? "Support" : "Soporte"}
            >
              <MessageSquare className="w-4 h-4" />
            </button>

            {/* Real Notification Bell + Portal Panel */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowNotifs((v) => !v)}
                className={`relative w-9 h-9 rounded-full flex items-center justify-center border transition-colors cursor-pointer ${
                  darkMode
                    ? "bg-gray-700/70 border-gray-600 text-gray-200 hover:bg-gray-700"
                    : "bg-slate-50 border-slate-200 text-gray-700 hover:bg-slate-100"
                }`}
                aria-label={isEn ? "Notifications" : "Notificaciones"}
                title={isEn ? "Notifications" : "Notificaciones"}
              >
                <Bell className="w-4 h-4" />
                {hasUnread && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-extrabold flex items-center justify-center shadow-sm ring-2 ring-white dark:ring-gray-800">
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                )}
              </button>

              <NotificationsPanel
                open={showNotifs}
                darkMode={darkMode}
                onClose={() => setShowNotifs(false)}
                onNavigateSection={(sec) => onSelectSection(sec as DashboardSectionKey)}
              />
            </div>

            {/* User Avatar Pill */}
            <div className="relative" ref={userMenuRef}>
              <button
                type="button"
                onClick={() => setShowUserMenu((v) => !v)}
                className={`flex items-center gap-2 pl-1.5 pr-3 py-1 rounded-full border transition-colors cursor-pointer ${
                  darkMode
                    ? "bg-gray-700/60 border-gray-600 hover:bg-gray-700"
                    : "bg-white border-slate-200 hover:bg-slate-50 shadow-2xs"
                }`}
              >
                <span className="w-7 h-7 rounded-full bg-red-600 text-white text-xs font-bold flex items-center justify-center">
                  {initial}
                </span>
                <span className="hidden sm:inline text-sm font-semibold">{displayFirst}</span>
                <ChevronDown className="w-3.5 h-3.5 text-gray-400" />
              </button>

              <AnimatePresence>
                {showUserMenu && (
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.97 }}
                    transition={{ duration: 0.16 }}
                    className={`absolute right-0 mt-2 w-60 rounded-2xl border p-2 shadow-xl z-40 text-sm ${
                      darkMode ? "bg-gray-800 border-gray-700 text-gray-100" : "bg-white border-slate-200 text-gray-800"
                    }`}
                  >
                    <div className={`px-3 py-2 border-b mb-1 ${darkMode ? "border-gray-700" : "border-slate-100"}`}>
                      <p className="font-bold truncate">{displayFirst}</p>
                      <p className="text-xs text-gray-400 truncate">{user?.email}</p>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        toggleLang();
                        setShowUserMenu(false);
                      }}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-gray-700 text-xs font-medium cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <Globe className="w-4 h-4 text-gray-400" /> {isEn ? "Language" : "Idioma"}
                      </span>
                      <span className="font-bold text-red-600">{lang.toUpperCase()}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowUserMenu(false);
                        navigate("/");
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-gray-700 text-xs font-medium cursor-pointer"
                    >
                      <Home className="w-4 h-4 text-gray-400" /> hsotrading.com
                    </button>

                    <button
                      type="button"
                      onClick={() => logout()}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 text-xs font-bold cursor-pointer mt-1"
                    >
                      <LogOut className="w-4 h-4" /> {isEn ? "Log Out" : "Cerrar Sesión"}
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        {/* Scrollable Workspace Content */}
        <main className="flex-1 overflow-y-auto pagination-thin-scroll px-[1.5%] py-[1.2%] pb-16">
          {children}
        </main>
      </div>
    </div>
  );
};

export default DashboardLayout;
