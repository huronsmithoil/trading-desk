import { httpClient } from "./httpClient";

export type AccountType = "business" | "natural";

export interface AuthUser {
  id: number;
  email: string;
  role: string;
  is_superadmin: boolean;
  first_name?: string | null;
  last_name?: string | null;
  phone?: string | null;
  company?: string | null;
  country?: string | null;
  website?: string | null;
  employee_count?: string | null;
  account_type: AccountType;
  kyc_status: string;
  kyc_gate?: string;
  observer_mode?: boolean;
  odoo_partner_id?: string | null;
  odoo_lead_id?: string | null;
  is_active: boolean;
}

export interface SignupPayload {
  account_type: AccountType;
  email: string;
  first_name: string;
  last_name: string;
  company?: string | null;
  country: string;
  phone: string;
  website?: string | null;
  employee_count?: string | null;
}

export interface SignupResponse {
  id: number;
  email: string;
  activation_required: boolean;
  email_dispatched: boolean;
  dev_activation_url?: string | null;
}

export interface ActivationInfo {
  email: string;
  first_name?: string | null;
  last_name?: string | null;
  company?: string | null;
  account_type: AccountType;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  refresh_token?: string | null;
  user?: AuthUser | null;
}

export const authApi = {
  async signup(payload: SignupPayload): Promise<SignupResponse> {
    const { data } = await httpClient.post<SignupResponse>("/auth/signup", payload);
    return data;
  },

  async getActivationDetails(token: string): Promise<ActivationInfo> {
    const { data } = await httpClient.get<ActivationInfo>("/auth/activation", {
      params: { t: token },
    });
    return data;
  },

  async completeActivation(token: string, password: string): Promise<{ ok: boolean; access_token: string; refresh_token?: string; user?: AuthUser }> {
    const { data } = await httpClient.post(
      "/auth/activation",
      { password },
      { params: { t: token } }
    );
    return data;
  },

  async resendActivation(email: string): Promise<{ ok: boolean; message: string }> {
    const { data } = await httpClient.post("/auth/activation/resend", { email });
    return data;
  },

  async login(email: string, password: string): Promise<TokenResponse> {
    const { data } = await httpClient.post<TokenResponse>("/auth/login", { email, password });
    return data;
  },

  async sessionCheck(): Promise<{ authenticated: boolean; user: AuthUser | null }> {
    const { data } = await httpClient.get("/auth/session-check");
    return data;
  },

  async getProfile(): Promise<AuthUser> {
    const { data } = await httpClient.get<AuthUser>("/auth/profile");
    return data;
  },

  async ping(refreshToken?: string | null): Promise<void> {
    await httpClient.post("/auth/ping", refreshToken ? { refresh_token: refreshToken } : {});
  },

  async logout(refreshToken?: string | null): Promise<void> {
    await httpClient.post("/auth/logout", refreshToken ? { refresh_token: refreshToken } : {});
  },

  async forgotPassword(email: string): Promise<{ success: boolean; message: string }> {
    const { data } = await httpClient.post("/auth/forgot-password", { email });
    return data;
  },

  async resetPassword(token: string, email: string, password: string): Promise<{ success: boolean; message: string }> {
    const { data } = await httpClient.post("/auth/reset-password", { token, email, password });
    return data;
  },
};
