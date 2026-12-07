import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  CreditCard,
  DollarSign,
  ExternalLink,
  FileText,
  Info,
  Printer,
  RefreshCw,
  Search,
  Shield,
  X,
} from "lucide-react";
import { useTheme } from "../../context/ThemeContext";
import { useLanguage } from "../../context/LanguageContext";
import {
  CustomerInvoice,
  LedgerTransaction,
  MyInvoicesResponse,
  TransactionSummary,
  fetchMyInvoices,
  fetchTransactionSummary,
  fetchTransactions,
} from "../../services/transactionsApi";
import { extractApiError } from "../../services/httpClient";
import { BILLING_TEST_MODE } from "./billingConfig";

type ActiveTab = "ledger" | "invoices" | "receipts";

function formatUsd(amount: number, symbol = "$"): string {
  const cleanSym = symbol === "USD" || !symbol ? "$" : symbol;
  return `${cleanSym}${Math.abs(amount).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

const StatCard: React.FC<{
  title: string;
  amount: string;
  subtitle: string;
  icon: React.ReactNode;
  iconBg: string;
  colorClass: string;
  dark: boolean;
}> = ({ title, amount, subtitle, icon, iconBg, colorClass, dark }) => (
  <div
    className={`p-5 rounded-2xl border transition-all duration-200 ${
      dark
        ? "bg-[#0b101a] border-slate-800/80 shadow-lg shadow-black/20 hover:border-slate-700"
        : "bg-white border-slate-200 hover:border-slate-300 shadow-sm"
    }`}
  >
    <div className="flex items-center justify-between">
      <span className={`text-[11px] font-bold uppercase tracking-wider ${dark ? "text-slate-400" : "text-slate-500"}`}>
        {title}
      </span>
      <div className={`p-2.5 rounded-xl ${iconBg}`}>{icon}</div>
    </div>
    <div className="mt-3">
      <div className={`text-2xl font-black tracking-tight tabular-nums ${colorClass}`}>{amount}</div>
      <div className={`text-xs mt-1 ${dark ? "text-slate-400" : "text-slate-500"}`}>{subtitle}</div>
    </div>
  </div>
);

const TransactionReceiptModal: React.FC<{
  tx: LedgerTransaction;
  darkMode: boolean;
  isEn: boolean;
  onClose: () => void;
}> = ({ tx, darkMode, isEn, onClose }) => {
  const isDebit = tx.direction === "debit";
  const txDate = new Date(tx.created_at);
  const party = tx.counterparty || (isEn ? "HSO Commercial Desk" : "Mesa Comercial HSO");

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
      <div
        className={`relative w-full max-w-md rounded-3xl overflow-hidden border shadow-2xl transition-all ${
          darkMode
            ? "bg-[#0b101a] border-slate-800 text-white shadow-red-950/20"
            : "bg-white border-slate-200 text-slate-900 shadow-slate-300"
        }`}
      >
        {/* Header */}
        <div
          className={`px-6 py-4 border-b flex items-center justify-between ${
            darkMode ? "border-slate-800/80 bg-slate-900/60" : "border-slate-100 bg-slate-50"
          }`}
        >
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-red-600/15 text-red-500 flex items-center justify-center">
              <Shield className="w-4 h-4" />
            </div>
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-red-500">
                HSO Trading Ledger
              </span>
              <h3 className="text-sm font-bold leading-none mt-0.5">
                {isEn ? "Transaction Receipt" : "Recibo de Transacción"}
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? "Close receipt" : "Cerrar recibo"}
            className={`p-2 rounded-xl transition-all cursor-pointer ${
              darkMode ? "hover:bg-slate-800 text-slate-400 hover:text-white" : "hover:bg-slate-200 text-slate-500"
            }`}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-6">
          <div className="text-center">
            <div
              className={`w-14 h-14 rounded-2xl mx-auto flex items-center justify-center text-xl font-black text-white shadow-lg mb-3 ${
                !isDebit
                  ? "bg-gradient-to-tr from-emerald-600 to-teal-400 shadow-emerald-500/20"
                  : "bg-gradient-to-tr from-red-600 to-rose-400 shadow-red-500/20"
              }`}
            >
              {party.charAt(0).toUpperCase()}
            </div>
            <div className="text-sm font-bold">{party}</div>
            <div className={`text-xs mt-0.5 ${darkMode ? "text-slate-400" : "text-slate-500"}`}>
              {txDate.toLocaleDateString(isEn ? "en-US" : "es-ES", {
                weekday: "short",
                year: "numeric",
                month: "short",
                day: "numeric",
              })}{" "}
              •{" "}
              {txDate.toLocaleTimeString(isEn ? "en-US" : "es-ES", {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </div>
            <div className="mt-3">
              <span
                className={`text-3xl font-black tracking-tight tabular-nums ${
                  isDebit ? "text-rose-500" : "text-emerald-500"
                }`}
              >
                {isDebit ? "-" : "+"}
                {formatUsd(tx.amount)}
              </span>
              <span
                className={`block text-xs font-semibold uppercase tracking-wider mt-0.5 ${
                  darkMode ? "text-slate-500" : "text-slate-400"
                }`}
              >
                {isEn ? `Settled Amount (${tx.currency})` : `Monto Liquidado (${tx.currency})`}
              </span>
            </div>
          </div>

          <div
            className={`rounded-2xl p-4 border space-y-2.5 text-xs ${
              darkMode ? "bg-slate-900/60 border-slate-800" : "bg-slate-50 border-slate-200"
            }`}
          >
            <div className="flex justify-between items-center">
              <span className={darkMode ? "text-slate-400" : "text-slate-500"}>
                {isEn ? "Operation Type" : "Tipo de Operación"}
              </span>
              <span
                className={`font-bold px-2.5 py-0.5 rounded-full text-[11px] ${
                  !isDebit
                    ? "bg-emerald-500/15 text-emerald-500 border border-emerald-500/30"
                    : "bg-rose-500/15 text-rose-500 border border-rose-500/30"
                }`}
              >
                {tx.transaction_type}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span className={darkMode ? "text-slate-400" : "text-slate-500"}>
                {isEn ? "Asset / Stream" : "Activo / Corriente"}
              </span>
              <span className="font-mono font-bold">{tx.commodity_symbol}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className={darkMode ? "text-slate-400" : "text-slate-500"}>
                {isEn ? "Settlement Method" : "Método de Liquidación"}
              </span>
              <span className="font-semibold">{tx.payment_method || (isEn ? "Wire / Bank Transfer" : "Transferencia Bancaria")}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className={darkMode ? "text-slate-400" : "text-slate-500"}>
                {isEn ? "Status" : "Estado"}
              </span>
              <span className="font-bold text-emerald-500">{tx.status}</span>
            </div>
            {tx.description && (
              <div className="flex justify-between items-start gap-3 pt-2 border-t border-dashed border-slate-300 dark:border-slate-700/60">
                <span className={darkMode ? "text-slate-400" : "text-slate-500"}>
                  {isEn ? "Concept" : "Concepto"}
                </span>
                <span className="font-medium text-right">{tx.description}</span>
              </div>
            )}
          </div>

          <div className="text-center pt-1">
            <div
              className={`text-[11px] font-mono tracking-widest ${
                darkMode ? "text-slate-400" : "text-slate-500"
              }`}
            >
              {tx.reference_id || `HSO-TX-${String(tx.id).padStart(6, "0")}`}
            </div>
          </div>
        </div>

        <div
          className={`px-6 py-4 border-t flex items-center gap-3 ${
            darkMode ? "border-slate-800 bg-slate-900/60" : "border-slate-100 bg-slate-50"
          }`}
        >
          <button
            type="button"
            onClick={() => window.print()}
            className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
              darkMode
                ? "border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200"
                : "border-slate-300 bg-white hover:bg-slate-100 text-slate-700"
            }`}
          >
            <Printer className="w-4 h-4" />
            <span>{isEn ? "Print" : "Imprimir"}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-red-600 via-red-500 to-rose-600 text-white text-xs font-bold shadow-md hover:opacity-90 transition-all cursor-pointer"
          >
            {isEn ? "Done" : "Aceptar"}
          </button>
        </div>
      </div>
    </div>
  );
};

const TransactionsBillingPanel: React.FC = () => {
  const { darkMode } = useTheme();
  const { lang } = useLanguage();
  const isEn = lang === "en";

  const [activeTab, setActiveTab] = useState<ActiveTab>("ledger");

  // Ledger state
  const [txns, setTxns] = useState<LedgerTransaction[]>([]);
  const [summary, setSummary] = useState<TransactionSummary>({
    status: "OK",
    days: 30,
    total_debits: 0,
    total_credits: 0,
    net_cash_flow: 0,
    transaction_count: 0,
  });
  const [txLoading, setTxLoading] = useState(true);
  const [txError, setTxError] = useState<string | null>(null);
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const [txFilter, setTxFilter] = useState<"all" | "debits" | "credits">("all");
  const [txSearch, setTxSearch] = useState("");
  const [selectedReceipt, setSelectedReceipt] = useState<LedgerTransaction | null>(null);

  // Invoices state (Odoo 19 ERP)
  const [invData, setInvData] = useState<MyInvoicesResponse | null>(null);
  const [invLoading, setInvLoading] = useState(true);
  const [invError, setInvError] = useState<string | null>(null);
  const [invFilter, setInvFilter] = useState<"all" | "pending" | "paid">("all");
  const [invSearch, setInvSearch] = useState("");

  const loadLedger = useCallback(async () => {
    setTxLoading(true);
    setTxError(null);
    try {
      const [listRes, sumRes] = await Promise.all([
        fetchTransactions({ days, limit: 200 }),
        fetchTransactionSummary(days),
      ]);
      setTxns(listRes.items);
      setSummary(sumRes);
    } catch (err) {
      setTxError(
        extractApiError(err, isEn ? "Error loading ledger transactions." : "Error cargando transacciones.")
      );
    } finally {
      setTxLoading(false);
    }
  }, [days, isEn]);

  const loadInvoices = useCallback(async () => {
    setInvLoading(true);
    setInvError(null);
    try {
      const res = await fetchMyInvoices(true);
      setInvData(res);
    } catch (err) {
      setInvError(
        extractApiError(err, isEn ? "Failed to load ERP billing invoices." : "No se pudieron cargar las facturas.")
      );
    } finally {
      setInvLoading(false);
    }
  }, [isEn]);

  useEffect(() => {
    loadLedger();
  }, [loadLedger]);

  useEffect(() => {
    loadInvoices();
  }, [loadInvoices]);

  const filteredTxns = useMemo(() => {
    const q = txSearch.trim().toLowerCase();
    return txns.filter((tx) => {
      if (txFilter === "debits" && tx.direction !== "debit") return false;
      if (txFilter === "credits" && tx.direction !== "credit") return false;
      if (!q) return true;
      return `${tx.commodity_symbol} ${tx.transaction_type} ${tx.counterparty || ""} ${tx.reference_id || ""} ${tx.description || ""}`
        .toLowerCase()
        .includes(q);
    });
  }, [txns, txFilter, txSearch]);

  const invoices = invData?.items || [];
  const filteredInvoices = useMemo(() => {
    const q = invSearch.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (invFilter === "paid" && inv.payment_state !== "paid") return false;
      if (invFilter === "pending" && inv.payment_state === "paid") return false;
      if (!q) return true;
      return `${inv.name} ${inv.partner_name || ""} ${inv.payment_state}`.toLowerCase().includes(q);
    });
  }, [invoices, invFilter, invSearch]);

  const getPaymentBadge = (paymentState: string) => {
    const map: Record<string, { es: string; en: string; cls: string }> = {
      paid: {
        es: "Pagada",
        en: "Paid",
        cls: darkMode ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30" : "bg-emerald-50 text-emerald-700 border-emerald-200",
      },
      not_paid: {
        es: "Pendiente",
        en: "Pending",
        cls: darkMode ? "bg-amber-500/15 text-amber-300 border-amber-500/30" : "bg-amber-50 text-amber-700 border-amber-200",
      },
      partial: {
        es: "Parcial",
        en: "Partial",
        cls: darkMode ? "bg-blue-500/15 text-blue-300 border-blue-500/30" : "bg-blue-50 text-blue-700 border-blue-200",
      },
      in_payment: {
        es: "En Pago",
        en: "In Payment",
        cls: darkMode ? "bg-indigo-500/15 text-indigo-300 border-indigo-500/30" : "bg-indigo-50 text-indigo-700 border-indigo-200",
      },
      reversed: {
        es: "Reversada",
        en: "Reversed",
        cls: darkMode ? "bg-slate-700 text-slate-300 border-slate-600" : "bg-slate-100 text-slate-600 border-slate-200",
      },
    };
    const badge = map[paymentState] || map.not_paid;
    return (
      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${badge.cls}`}>
        {isEn ? badge.en : badge.es}
      </span>
    );
  };

  const isOverdue = (inv: CustomerInvoice) => {
    if (!inv.invoice_date_due || inv.payment_state === "paid") return false;
    return inv.invoice_date_due < new Date().toISOString().slice(0, 10);
  };

  const formatDate = (dateStr: string | null) => {
    if (!dateStr) return "—";
    try {
      const d = new Date(`${dateStr}T00:00:00Z`);
      return d.toLocaleDateString(isEn ? "en-US" : "es-ES", { timeZone: "UTC" });
    } catch {
      return dateStr;
    }
  };

  const tabs: Array<{ id: ActiveTab; label: string; icon: React.ReactNode }> = [
    {
      id: "ledger",
      label: isEn ? "Account Transactions" : "Transacciones de Cuenta",
      icon: <Activity className="w-4 h-4" />,
    },
    {
      id: "invoices",
      label: isEn ? "Billing & Invoices (ERP)" : "Facturación y Recibos (ERP)",
      icon: <FileText className="w-4 h-4" />,
    },
    {
      id: "receipts",
      label: isEn ? "Digital Receipts" : "Comprobantes Digitales",
      icon: <Shield className="w-4 h-4" />,
    },
  ];

  const isBillingTestMode = BILLING_TEST_MODE || !invData?.odoo_connected;

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {selectedReceipt && (
        <TransactionReceiptModal
          tx={selectedReceipt}
          darkMode={darkMode}
          isEn={isEn}
          onClose={() => setSelectedReceipt(null)}
        />
      )}

      {/* Executive Hero Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-red-600 via-red-500 to-rose-600 flex items-center justify-center text-white shadow-lg shadow-red-950/25 shrink-0">
            <Activity className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className={`text-xl md:text-2xl font-black tracking-tight ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
                {isEn ? "Transactions & Billing" : "Historial de Transacciones y Facturación"}
              </h2>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-red-600/10 text-red-600 dark:text-red-400 border border-red-500/20">
                REAL-TIME LEDGER
              </span>
            </div>
            <p className={`text-xs mt-1 ${darkMode ? "text-slate-400" : "text-slate-500"}`}>
              {isEn
                ? "Settled account movements, Odoo 19 ERP invoices, and printable institutional receipts"
                : "Movimientos liquidados en cuenta, facturación Odoo 19 ERP y comprobantes institucionales"}
            </p>
          </div>
        </div>
      </div>

      {/* Tab Switcher Pills */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold transition-all duration-200 whitespace-nowrap cursor-pointer ${
                active
                  ? "bg-gradient-to-r from-red-600 via-red-500 to-rose-600 text-white shadow-lg shadow-red-950/25"
                  : darkMode
                  ? "bg-[#0b101a] border border-slate-800 text-slate-400 hover:text-white hover:border-slate-700"
                  : "bg-white border border-slate-200 text-slate-600 hover:text-slate-900 shadow-sm"
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1 & TAB 3: LEDGER TRANSACTIONS & DIGITAL RECEIPTS */}
      {(activeTab === "ledger" || activeTab === "receipts") && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              title={isEn ? "Total Debits / Outflows" : "Total Débitos / Salidas"}
              amount={formatUsd(summary.total_debits)}
              subtitle={isEn ? "Settled outgoing charges" : "Cargos y pagos salientes liquidados"}
              icon={<ArrowDownLeft className="w-5 h-5 text-rose-500" />}
              iconBg="bg-rose-500/10"
              colorClass="text-rose-500"
              dark={darkMode}
            />
            <StatCard
              title={isEn ? "Total Credits / Inflows" : "Total Créditos / Entradas"}
              amount={formatUsd(summary.total_credits)}
              subtitle={isEn ? "Deposits & received settlements" : "Depósitos y abonos recibidos"}
              icon={<ArrowUpRight className="w-5 h-5 text-emerald-500" />}
              iconBg="bg-emerald-500/10"
              colorClass="text-emerald-500"
              dark={darkMode}
            />
            <StatCard
              title={isEn ? "Net Cash Flow" : "Flujo Neto"}
              amount={`${summary.net_cash_flow >= 0 ? "+" : "-"}${formatUsd(summary.net_cash_flow)}`}
              subtitle={isEn ? "Net operational balance" : "Balance neto del periodo"}
              icon={<DollarSign className="w-5 h-5 text-red-500" />}
              iconBg="bg-red-500/10"
              colorClass={summary.net_cash_flow >= 0 ? "text-emerald-500" : "text-rose-500"}
              dark={darkMode}
            />
            <StatCard
              title={isEn ? "Recorded Operations" : "Operaciones Registradas"}
              amount={String(summary.transaction_count)}
              subtitle={isEn ? `Active window: ${days} days` : `Ventana activa de ${days} días`}
              icon={<CreditCard className="w-5 h-5 text-blue-500" />}
              iconBg="bg-blue-500/10"
              colorClass={darkMode ? "text-white" : "text-slate-900"}
              dark={darkMode}
            />
          </div>

          {/* Filter & Control Bar */}
          <div
            className={`p-4 rounded-2xl border flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4 ${
              darkMode ? "bg-[#0b101a] border-slate-800/80 shadow-md" : "bg-white border-slate-200 shadow-sm"
            }`}
          >
            <div className="relative flex-1 max-w-md">
              <Search className={`absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 ${darkMode ? "text-slate-500" : "text-slate-400"}`} />
              <input
                type="text"
                value={txSearch}
                onChange={(e) => setTxSearch(e.target.value)}
                placeholder={
                  isEn
                    ? "Search by counterparty, reference or asset..."
                    : "Buscar por contraparte, referencia o activo..."
                }
                className={`w-full pl-10 pr-8 py-2 rounded-xl text-xs font-medium border outline-none transition-all ${
                  darkMode
                    ? "bg-slate-900/60 border-slate-700/80 text-white placeholder-slate-500 focus:border-red-500"
                    : "bg-slate-50 border-slate-200 text-slate-800 placeholder-slate-400 focus:border-red-500 focus:bg-white"
                }`}
              />
              {txSearch && (
                <button
                  type="button"
                  onClick={() => setTxSearch("")}
                  aria-label={isEn ? "Clear search" : "Limpiar búsqueda"}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-red-500 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className={`p-1 rounded-xl border flex items-center gap-1 ${darkMode ? "bg-slate-900 border-slate-800" : "bg-slate-100 border-slate-200"}`}>
                {[
                  { id: "all" as const, label: isEn ? `All (${txns.length})` : `Todos (${txns.length})` },
                  { id: "debits" as const, label: isEn ? "Outflows" : "Salidas" },
                  { id: "credits" as const, label: isEn ? "Inflows" : "Entradas" },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setTxFilter(f.id)}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      txFilter === f.id
                        ? "bg-gradient-to-r from-red-600 to-red-500 text-white shadow-sm"
                        : darkMode
                        ? "text-slate-400 hover:text-white"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className={`p-1 rounded-xl border flex items-center gap-1 ${darkMode ? "bg-slate-900 border-slate-800" : "bg-slate-100 border-slate-200"}`}>
                {([7, 30, 90] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDays(d)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      days === d
                        ? "bg-slate-800 text-white shadow-sm"
                        : darkMode
                        ? "text-slate-400 hover:text-white"
                        : "text-slate-500 hover:text-slate-900"
                    }`}
                  >
                    {d}D
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={loadLedger}
                disabled={txLoading}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                  darkMode
                    ? "bg-slate-900/80 border-slate-700/80 hover:bg-slate-800 text-slate-300"
                    : "bg-white border-slate-200 hover:bg-slate-50 text-slate-700 shadow-sm"
                } disabled:opacity-50`}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${txLoading ? "animate-spin text-red-500" : ""}`} />
                <span className="hidden sm:inline">{isEn ? "Refresh" : "Actualizar"}</span>
              </button>
            </div>
          </div>

          {txError && (
            <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs flex items-center gap-3">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{txError}</span>
            </div>
          )}

          {/* Ledger Table */}
          <div
            className={`rounded-2xl border overflow-hidden transition-all ${
              darkMode ? "bg-[#0b101a] border-slate-800/80 shadow-xl shadow-black/20" : "bg-white border-slate-200 shadow-sm"
            }`}
          >
            {txLoading ? (
              <div className="p-16 text-center">
                <RefreshCw className="animate-spin mx-auto mb-3 text-red-500 w-7 h-7" />
                <div className={`text-sm font-bold ${darkMode ? "text-white" : "text-slate-900"}`}>
                  {isEn ? "Synchronizing ledger movements..." : "Sincronizando movimientos..."}
                </div>
              </div>
            ) : filteredTxns.length === 0 ? (
              <div className="p-16 text-center">
                <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800/60 flex items-center justify-center mx-auto mb-3 text-slate-400">
                  <Activity className="w-6 h-6" />
                </div>
                <div className={`text-sm font-bold ${darkMode ? "text-white" : "text-slate-900"}`}>
                  {isEn ? "No settled transactions recorded yet" : "No hay transacciones registradas todavía"}
                </div>
                <p className={`text-xs mt-1 max-w-md mx-auto ${darkMode ? "text-slate-400" : "text-slate-500"}`}>
                  {txSearch
                    ? isEn
                      ? "No movements match your search filter."
                      : "No hay registros que coincidan con el término de búsqueda."
                    : isEn
                    ? "Verified ledger credits, invoice settlements and commodity operations will appear here automatically."
                    : "Los abonos, liquidaciones de facturas y movimientos de cuenta aparecerán aquí automáticamente."}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr
                      className={`text-[11px] uppercase tracking-wider font-bold border-b ${
                        darkMode
                          ? "bg-slate-900/60 border-slate-800 text-slate-400"
                          : "bg-slate-50 border-slate-200 text-slate-500"
                      }`}
                    >
                      <th className="py-3.5 px-6">{isEn ? "Counterparty & Detail" : "Contraparte & Detalle"}</th>
                      <th className="py-3.5 px-5">{isEn ? "Type / Asset" : "Tipo / Activo"}</th>
                      <th className="py-3.5 px-5">{isEn ? "Date & Time" : "Fecha & Hora"}</th>
                      <th className="py-3.5 px-6 text-right">{isEn ? "Amount" : "Monto"}</th>
                      <th className="py-3.5 px-6 text-center">{isEn ? "Receipt" : "Comprobante"}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                    {filteredTxns.map((tx) => {
                      const isDebit = tx.direction === "debit";
                      const d = new Date(tx.created_at);
                      return (
                        <tr
                          key={tx.id}
                          className={`transition-colors ${
                            darkMode ? "hover:bg-slate-900/60" : "hover:bg-slate-50/90"
                          }`}
                        >
                          <td className="py-4 px-6">
                            <div className="flex items-center gap-3">
                              <div
                                className={`w-9 h-9 rounded-xl flex items-center justify-center text-white text-xs font-black shrink-0 ${
                                  !isDebit
                                    ? "bg-gradient-to-tr from-emerald-600 to-teal-500"
                                    : "bg-gradient-to-tr from-red-600 to-rose-500"
                                }`}
                              >
                                {(tx.counterparty || tx.commodity_symbol || "H").charAt(0).toUpperCase()}
                              </div>
                              <div>
                                <div className={`text-xs font-bold ${darkMode ? "text-white" : "text-slate-900"}`}>
                                  {tx.counterparty || "HSO Trading"}
                                </div>
                                <div className={`text-[11px] ${darkMode ? "text-slate-400" : "text-slate-500"}`}>
                                  {tx.description || tx.reference_id || tx.idempotency_key}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-4 px-5">
                            <span
                              className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                                !isDebit
                                  ? "bg-emerald-500/15 text-emerald-500 border-emerald-500/30"
                                  : "bg-rose-500/15 text-rose-500 border-rose-500/30"
                              }`}
                            >
                              {tx.transaction_type}
                            </span>
                            <div className={`text-[11px] font-mono mt-1 ${darkMode ? "text-slate-400" : "text-slate-500"}`}>
                              {tx.commodity_symbol}
                            </div>
                          </td>
                          <td className="py-4 px-5">
                            <div className={`text-xs font-medium ${darkMode ? "text-slate-200" : "text-slate-700"}`}>
                              {d.toLocaleDateString(isEn ? "en-US" : "es-ES", {
                                month: "short",
                                day: "numeric",
                                year: "numeric",
                              })}
                            </div>
                            <div className={`text-[11px] ${darkMode ? "text-slate-400" : "text-slate-500"}`}>
                              {d.toLocaleTimeString(isEn ? "en-US" : "es-ES", {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </div>
                          </td>
                          <td className="py-4 px-6 text-right tabular-nums">
                            <div className={`text-sm font-black ${isDebit ? "text-rose-500" : "text-emerald-500"}`}>
                              {isDebit ? "-" : "+"}
                              {formatUsd(tx.amount)}
                            </div>
                            <div className={`text-[10px] ${darkMode ? "text-slate-400" : "text-slate-500"}`}>
                              {tx.payment_method || tx.currency}
                            </div>
                          </td>
                          <td className="py-4 px-6 text-center">
                            <button
                              type="button"
                              onClick={() => setSelectedReceipt(tx)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-red-600 via-red-500 to-rose-600 text-white text-xs font-bold shadow-sm hover:opacity-95 cursor-pointer transition-all"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              <span>{isEn ? "View Receipt" : "Ver Recibo"}</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: BILLING & INVOICES (ODOO 19 ERP) */}
      {activeTab === "invoices" && (
        <div className="space-y-6">
          {isBillingTestMode && (
            <div
              className={`p-4 rounded-2xl border flex items-start gap-3 text-xs ${
                darkMode
                  ? "bg-amber-500/10 border-amber-500/30 text-amber-200"
                  : "bg-amber-50 border-amber-200 text-amber-900"
              }`}
            >
              <Info className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
              <div>
                <strong className="font-bold">
                  {isEn ? "ERP Billing Preview (Test Mode):" : "Facturación ERP en Modo Prueba:"}
                </strong>{" "}
                {isEn
                  ? "Odoo 19 invoice integration is wired (/api/invoices/my-invoices) and standing by for live ERP sync activation."
                  : "La conexión de facturación con Odoo 19 ERP ya está preparada (/api/invoices/my-invoices) y lista para activarse cuando finalices el enlace productivo."}
              </div>
            </div>
          )}

          {/* Billing KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              title={isEn ? "Total Billed" : "Total Facturado"}
              amount={formatUsd(invData?.summary?.total_billed || 0)}
              subtitle={isEn ? "Issued Odoo ERP invoices" : "Facturas emitidas en Odoo ERP"}
              icon={<FileText className="w-5 h-5 text-red-500" />}
              iconBg="bg-red-500/10"
              colorClass={darkMode ? "text-white" : "text-slate-900"}
              dark={darkMode}
            />
            <StatCard
              title={isEn ? "Paid Amount" : "Monto Pagado"}
              amount={formatUsd(invData?.summary?.total_paid || 0)}
              subtitle={isEn ? "Verified settled invoices" : "Facturas conciliadas y pagadas"}
              icon={<CheckCircle2 className="w-5 h-5 text-emerald-500" />}
              iconBg="bg-emerald-500/10"
              colorClass="text-emerald-500"
              dark={darkMode}
            />
            <StatCard
              title={isEn ? "Pending Balance" : "Saldo Pendiente"}
              amount={formatUsd(invData?.summary?.total_pending || 0)}
              subtitle={isEn ? "Outstanding invoice balance" : "Saldo abierto por liquidar"}
              icon={<Clock className="w-5 h-5 text-amber-500" />}
              iconBg="bg-amber-500/10"
              colorClass="text-amber-500"
              dark={darkMode}
            />
            <StatCard
              title={isEn ? "Overdue Invoices" : "Facturas Vencidas"}
              amount={String(invData?.summary?.overdue_count || 0)}
              subtitle={
                invData?.odoo_connected
                  ? isEn
                    ? "Odoo ERP Connected"
                    : "Odoo ERP Conectado"
                  : isEn
                  ? "Standing by for ERP sync"
                  : "En espera de sincronización ERP"
              }
              icon={<AlertCircle className="w-5 h-5 text-rose-500" />}
              iconBg="bg-rose-500/10"
              colorClass="text-rose-500"
              dark={darkMode}
            />
          </div>

          {/* Invoice Filter Bar */}
          <div
            className={`p-4 rounded-2xl border flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4 ${
              darkMode ? "bg-[#0b101a] border-slate-800/80 shadow-md" : "bg-white border-slate-200 shadow-sm"
            }`}
          >
            <div className="relative flex-1 max-w-md">
              <Search className={`absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 ${darkMode ? "text-slate-500" : "text-slate-400"}`} />
              <input
                type="text"
                value={invSearch}
                onChange={(e) => setInvSearch(e.target.value)}
                placeholder={isEn ? "Search by invoice number or status..." : "Buscar por número de factura o estado..."}
                className={`w-full pl-10 pr-8 py-2 rounded-xl text-xs font-medium border outline-none transition-all ${
                  darkMode
                    ? "bg-slate-900/60 border-slate-700/80 text-white placeholder-slate-500 focus:border-red-500"
                    : "bg-slate-50 border-slate-200 text-slate-800 placeholder-slate-400 focus:border-red-500 focus:bg-white"
                }`}
              />
              {invSearch && (
                <button
                  type="button"
                  onClick={() => setInvSearch("")}
                  aria-label={isEn ? "Clear search" : "Limpiar búsqueda"}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-red-500 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className={`p-1 rounded-xl border flex items-center gap-1 ${darkMode ? "bg-slate-900 border-slate-800" : "bg-slate-100 border-slate-200"}`}>
                {[
                  { id: "all" as const, label: isEn ? "All" : "Todas" },
                  { id: "pending" as const, label: isEn ? "Pending" : "Pendientes" },
                  { id: "paid" as const, label: isEn ? "Paid" : "Pagadas" },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setInvFilter(f.id)}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      invFilter === f.id
                        ? "bg-gradient-to-r from-red-600 to-red-500 text-white shadow-sm"
                        : darkMode
                        ? "text-slate-400 hover:text-white"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={loadInvoices}
                disabled={invLoading}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                  darkMode
                    ? "bg-slate-900/80 border-slate-700/80 hover:bg-slate-800 text-slate-300"
                    : "bg-white border-slate-200 hover:bg-slate-50 text-slate-700 shadow-sm"
                } disabled:opacity-50`}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${invLoading ? "animate-spin text-red-500" : ""}`} />
                <span className="hidden sm:inline">{isEn ? "Sync ERP" : "Sincronizar ERP"}</span>
              </button>
            </div>
          </div>

          {invError && (
            <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs flex items-center gap-3">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{invError}</span>
            </div>
          )}

          {/* Invoices Table */}
          <div
            className={`rounded-2xl border overflow-hidden transition-all ${
              darkMode ? "bg-[#0b101a] border-slate-800/80 shadow-xl shadow-black/20" : "bg-white border-slate-200 shadow-sm"
            }`}
          >
            {invLoading ? (
              <div className="p-16 text-center">
                <RefreshCw className="animate-spin mx-auto mb-3 text-red-500 w-7 h-7" />
                <div className={`text-sm font-bold ${darkMode ? "text-white" : "text-slate-900"}`}>
                  {isEn ? "Checking Odoo 19 ERP invoices..." : "Consultando facturación en Odoo 19 ERP..."}
                </div>
              </div>
            ) : filteredInvoices.length === 0 ? (
              <div className="p-16 text-center">
                <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800/60 flex items-center justify-center mx-auto mb-3 text-slate-400">
                  <FileText className="w-6 h-6" />
                </div>
                <div className={`text-sm font-bold ${darkMode ? "text-white" : "text-slate-900"}`}>
                  {isEn ? "No invoices available" : "No se encontraron facturas"}
                </div>
                <p className={`text-xs mt-1 max-w-md mx-auto ${darkMode ? "text-slate-400" : "text-slate-500"}`}>
                  {invData?.odoo_connected
                    ? isEn
                      ? "Your account has no issued ERP invoices matching the active filter."
                      : "Tu cuenta no registra facturas emitidas para el filtro seleccionado."
                    : isEn
                    ? "Once your Odoo 19 ERP sync is enabled, your invoices and portal PDF links will appear here."
                    : "Al activar la sincronización con Odoo 19 ERP, tus facturas y enlaces PDF de pago aparecerán aquí."}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr
                      className={`text-[11px] uppercase tracking-wider font-bold border-b ${
                        darkMode
                          ? "bg-slate-900/60 border-slate-800 text-slate-400"
                          : "bg-slate-50 border-slate-200 text-slate-500"
                      }`}
                    >
                      <th className="py-3.5 px-6">{isEn ? "Number" : "Número"}</th>
                      <th className="py-3.5 px-5">{isEn ? "Issue Date" : "Emisión"}</th>
                      <th className="py-3.5 px-5">{isEn ? "Due Date" : "Vencimiento"}</th>
                      <th className="py-3.5 px-5 text-right">{isEn ? "Total" : "Total"}</th>
                      <th className="py-3.5 px-5 text-right">{isEn ? "Balance" : "Saldo"}</th>
                      <th className="py-3.5 px-5 text-center">{isEn ? "Status" : "Estado"}</th>
                      <th className="py-3.5 px-6 text-center">{isEn ? "Action" : "Acción"}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 tabular-nums">
                    {filteredInvoices.map((inv) => (
                      <tr
                        key={inv.id}
                        className={`transition-colors ${
                          darkMode ? "hover:bg-slate-900/60" : "hover:bg-slate-50/90"
                        }`}
                      >
                        <td className="py-3.5 px-6 text-xs font-bold">
                          <span>{inv.name}</span>
                          {isOverdue(inv) && (
                            <span className="ml-2 px-1.5 py-0.5 rounded bg-red-500/15 text-red-500 text-[10px] font-extrabold">
                              {isEn ? "OVERDUE" : "VENCIDA"}
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-5 text-xs">{formatDate(inv.invoice_date)}</td>
                        <td className="py-3.5 px-5 text-xs">{formatDate(inv.invoice_date_due)}</td>
                        <td className="py-3.5 px-5 text-xs text-right font-mono font-bold">
                          {formatUsd(inv.amount_total, inv.currency_symbol)}
                        </td>
                        <td className="py-3.5 px-5 text-xs text-right font-mono font-bold">
                          {formatUsd(inv.amount_residual, inv.currency_symbol)}
                        </td>
                        <td className="py-3.5 px-5 text-center">{getPaymentBadge(inv.payment_state)}</td>
                        <td className="py-3.5 px-6 text-center">
                          {inv.invoice_portal_url ? (
                            <a
                              href={inv.invoice_portal_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-red-600/10 text-red-600 dark:text-red-400 hover:bg-red-600 hover:text-white text-xs font-bold transition-colors"
                            >
                              <span>{isEn ? "View" : "Ver"}</span>
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          ) : (
                            <span className="text-xs opacity-50">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default TransactionsBillingPanel;
