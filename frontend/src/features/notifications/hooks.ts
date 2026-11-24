"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCurrentUser } from "@/features/auth/hooks";
import { notificationsApi } from "./api";
import type { NotificationQuery } from "./types";

/** The number on the bell. Checked every minute while the tab is visible, and when you come back to it. */
export function useUnreadCount() {
  const { data: user } = useCurrentUser();

  return useQuery({
    queryKey: ["notifications", "unread"],
    queryFn: async () => (await notificationsApi.unreadCount()).unreadCount,
    enabled: Boolean(user),
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    staleTime: 30_000,
  });
}

export function useNotifications(query: NotificationQuery, options: { enabled?: boolean } = {}) {
  const { data: user } = useCurrentUser();

  return useQuery({
    queryKey: ["notifications", "list", query],
    queryFn: () => notificationsApi.list(query),
    enabled: Boolean(user) && (options.enabled ?? true),
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: true,
    staleTime: 15_000,
  });
}

function useRefreshNotifications() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ["notifications"] });
}

export function useMarkRead() {
  const refresh = useRefreshNotifications();
  return useMutation({ mutationFn: (id: string) => notificationsApi.markRead(id), onSettled: refresh });
}

export function useMarkAllRead() {
  const refresh = useRefreshNotifications();
  return useMutation({ mutationFn: () => notificationsApi.markAllRead(), onSettled: refresh });
}