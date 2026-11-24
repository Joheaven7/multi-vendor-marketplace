"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCurrentUser } from "@/features/auth/hooks";
import { adminSettingsApi } from "./api";
import type { AdminSettings } from "./types";

const KEY = ["admin-settings"] as const;

export function useAdminSettings() {
  const { data: user } = useCurrentUser();

  return useQuery({
    queryKey: KEY,
    queryFn: async () => (await adminSettingsApi.get()).settings,
    enabled: user?.role === "ADMIN",
  });
}

export function useUpdateAdminSettings() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (settings: AdminSettings) => (await adminSettingsApi.update(settings)).settings,
    onSuccess: (settings) => {
      queryClient.setQueryData(KEY, settings);
      // Carts show the delivery fee, so they should not keep the old one.
      void queryClient.invalidateQueries({ queryKey: ["cart"] });
      void queryClient.invalidateQueries({ queryKey: ["checkout"] });
    },
  });
}