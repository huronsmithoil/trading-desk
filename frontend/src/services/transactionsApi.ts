import { httpClient } from "./httpClient";

export interface LedgerTransaction {
  id: number;
  idempotency_key: string;
  commodity_symbol: string;
  transaction_type: string;
  direction: "debit" | "credit" | string;
  amount: number;
  balance_before: number;
  balance_after: number;
  currency: string;
  counterparty?: string | null;
  payment_method?: string | null;
  reference_id?: string | null;
  description?: string | null;
  status: string;
  created_at: string;
}

export interface TransactionSummary {
  status: string;
  days: number;
  total_debits: number;
  total_credits: number;
  net_cash_flow: number;
  transaction_count: number;
}

export interface CustomerInvoice {
  id: number;
  name: string;
  partner_name?: string | null;
  invoice_date: string | null;
  invoice_date_due: string | null;
  amount_total: number;
  amount_residual: number;
  amount_untaxed?: number | null;
  amount_tax?: number | null;
  currency_symbol: string;
  state: string;
  payment_state: string;
  move_type: string;
  invoice_portal_url: string | null;
}

export interface MyInvoicesResponse {
  status: string;
  mode: "TEST_MODE" | "LIVE" | string;
  odoo_connected: boolean;
  total: number;
  summary: {
    total_billed: number;
    total_paid: number;
    total_pending: number;
    overdue_count: number;
  };
  items: CustomerInvoice[];
}

export async function fetchTransactions(params?: {
  days?: number;
  tx_type?: "all" | "debits" | "credits";
  search?: string;
  limit?: number;
}): Promise<{ total: number; items: LedgerTransaction[] }> {
  const { data } = await httpClient.get<{ total: number; items: LedgerTransaction[] }>("/transactions", {
    params,
  });
  return { total: Number(data?.total || 0), items: Array.isArray(data?.items) ? data.items : [] };
}

export async function fetchTransactionSummary(days = 30): Promise<TransactionSummary> {
  const { data } = await httpClient.get<TransactionSummary>("/transactions/summary", {
    params: { days },
  });
  return data;
}

export async function fetchMyInvoices(includePaid = true): Promise<MyInvoicesResponse> {
  const { data } = await httpClient.get<MyInvoicesResponse>("/invoices/my-invoices", {
    params: { include_paid: includePaid },
  });
  return data;
}

export async function fetchInvoicePortalUrl(invoiceId: number): Promise<string | null> {
  const { data } = await httpClient.get<{ portal_url?: string }>(`/invoices/${invoiceId}/portal-url`);
  return data?.portal_url || null;
}
