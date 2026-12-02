import axios, { AxiosError, InternalAxiosRequestConfig } from "axios";
import { tokenProvider } from "./tokenProvider";

export const httpClient = axios.create({
  baseURL: "/api",
  timeout: 15000,
  withCredentials: true,
  headers: {
    "Content-Type": "application/json",
    Accept: "application/json",
  },
});

httpClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = tokenProvider.getAccess();
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let refreshPromise: Promise<string | null> | null = null;

async function attemptTokenRefresh(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    try {
      const rt = tokenProvider.getRefresh();
      const resp = await axios.post(
        "/api/auth/refresh",
        rt ? { refresh_token: rt } : {},
        { withCredentials: true, timeout: 10000 }
      );
      const nextAccess = resp.data?.access_token as string | undefined;
      const nextRefresh = resp.data?.refresh_token as string | undefined;
      if (nextAccess) {
        tokenProvider.setAccess(nextAccess);
        if (nextRefresh) tokenProvider.setRefresh(nextRefresh);
        return nextAccess;
      }
      return null;
    } catch {
      tokenProvider.clear();
      return null;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

httpClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as (InternalAxiosRequestConfig & { _retry?: boolean }) | undefined;
    const status = error.response?.status;
    const reqUrl = originalRequest?.url || "";

    const isAuthMutation =
      reqUrl.includes("/auth/login") ||
      reqUrl.includes("/auth/refresh") ||
      reqUrl.includes("/auth/signup") ||
      reqUrl.includes("/auth/activation");

    if (status === 401 && originalRequest && !originalRequest._retry && !isAuthMutation) {
      originalRequest._retry = true;
      const newToken = await attemptTokenRefresh();
      if (newToken && originalRequest.headers) {
        originalRequest.headers.Authorization = `Bearer ${newToken}`;
        return httpClient(originalRequest);
      }
    }
    return Promise.reject(error);
  }
);

export function extractApiError(err: unknown, fallback = "Unexpected error occurred"): string {
  if (axios.isAxiosError(err)) {
    const detail = (err.response?.data as any)?.detail;
    if (typeof detail === "string" && detail.trim()) return detail;
    if (Array.isArray(detail) && detail[0]?.msg) return String(detail[0].msg);
    if (err.message) return err.message;
  }
  if (err instanceof Error) return err.message;
  return fallback;
}
