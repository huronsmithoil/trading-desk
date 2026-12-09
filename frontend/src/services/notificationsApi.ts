import { httpClient } from "./httpClient";

export interface BackendNotification {
  id: number;
  user_id: number;
  title: string;
  message: string;
  category: string;
  open_url?: string | null;
  is_read: boolean;
  created_at: string;
}

export async function fetchNotifications(limit = 40, unreadOnly = false): Promise<BackendNotification[]> {
  const { data } = await httpClient.get<BackendNotification[]>("/notifications", {
    params: { limit, unread_only: unreadOnly },
  });
  return Array.isArray(data) ? data : [];
}

export async function fetchUnreadNotificationsCount(): Promise<number> {
  const { data } = await httpClient.get<{ unread_count: number }>("/notifications/unread-count");
  return Number(data?.unread_count || 0);
}

export async function markNotificationRead(id: number): Promise<void> {
  await httpClient.post(`/notifications/${id}/read`);
}

export async function markAllNotificationsRead(): Promise<void> {
  await httpClient.post("/notifications/read-all");
}

export async function deleteNotification(id: number): Promise<void> {
  await httpClient.delete(`/notifications/${id}`);
}
