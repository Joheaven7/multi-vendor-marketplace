import { api } from "@/lib/api-client";
import type { NotificationPage, NotificationQuery } from "./types";

export const notificationsApi = {
  unreadCount: () => api.get<{ unreadCount: number }>("/notifications/unread-count"),

  list: ({ unread, page, limit }: NotificationQuery) => {
    const params = new URLSearchParams({ page: String(page), limit: String(limit) });
    if (unread) params.set("unread", "true");
    return api.get<NotificationPage>(`/notifications?${params.toString()}`);
  },

  markRead: (id: string) => api.patch<{ message: string }>(`/notifications/${id}/read`),

  markAllRead: () => api.post<{ updated: number }>("/notifications/read-all"),
};