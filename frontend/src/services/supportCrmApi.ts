import { httpClient } from "./httpClient";

export type CounterpartyRole = "buyer" | "seller" | "both" | "broker";
export type TicketCategory = "question" | "technical" | "complaint" | "kyc" | "feedback";
export type TicketPriority = "0" | "1" | "2" | "3";
export type FeedbackKind = "suggestion" | "question" | "complaint";

export interface CrmContactPayload {
  full_name: string;
  email: string;
  company?: string | null;
  phone?: string | null;
  counterparty_role: CounterpartyRole;
  subject: string;
  message: string;
  context_url?: string | null;
}

export interface CrmContactResult {
  ok: boolean;
  lead_id: number;
  partner_id: number;
  message: string;
}

export interface SupportTicketPayload {
  subject: string;
  category: TicketCategory;
  priority: TicketPriority;
  message: string;
  context_url?: string | null;
  phone?: string | null;
  company?: string | null;
}

export interface SupportTicketCreated {
  ok: boolean;
  ticket_id: number;
  ticket_ref: string;
  stage: string;
  team: string;
  partner_id: number;
}

export interface SupportTicketItem {
  ticket_id: number;
  ticket_ref: string;
  name: string;
  category: string;
  stage: string;
  team: string;
  priority: string;
  context_url?: string | null;
  question_preview?: string | null;
  created_at: string;
}

export interface SupportTicketListResult {
  odoo_connected: boolean;
  total: number;
  items: SupportTicketItem[];
}

export interface FeedbackPayload {
  feedback_type: FeedbackKind;
  subject: string;
  message: string;
  rating?: number | null;
  context_url?: string | null;
  full_name?: string | null;
  email?: string | null;
  company?: string | null;
}

export const supportCrmApi = {
  async submitCrmContact(payload: CrmContactPayload): Promise<CrmContactResult> {
    const { data } = await httpClient.post<CrmContactResult>("/crm/contact", payload);
    return data;
  },

  async createTicket(payload: SupportTicketPayload): Promise<SupportTicketCreated> {
    const { data } = await httpClient.post<SupportTicketCreated>("/support/tickets", payload);
    return data;
  },

  async listMyTickets(limit = 20): Promise<SupportTicketListResult> {
    const { data } = await httpClient.get<SupportTicketListResult>("/support/tickets", {
      params: { limit },
    });
    return data;
  },

  async submitFeedback(payload: FeedbackPayload): Promise<SupportTicketCreated> {
    const { data } = await httpClient.post<SupportTicketCreated>("/support/feedback", payload);
    return data;
  },
};
