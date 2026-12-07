"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCurrentUser } from "@/features/auth/hooks";
import { api } from "@/lib/api-client";
import type { SellerSettings, StoreProfile } from "./types";

export function useStoreProfile() {
  const { data: user } = useCurrentUser();
  return useQuery({
    queryKey: ["seller-profile", "store"],
    queryFn: async () => (await api.get<{ store: StoreProfile }>("/seller/store")).store,
    enabled: user?.role === "SELLER",
  });
}

export function useUpdateStore() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { storeName: string; description: string }) =>
      (await api.put<{ store: StoreProfile }>("/seller/store", input)).store,
    onSuccess: (store) => queryClient.setQueryData(["seller-profile", "store"], store),
  });
}

export function useSellerSettings() {
  const { data: user } = useCurrentUser();
  return useQuery({
    queryKey: ["seller-profile", "settings"],
    queryFn: async () => (await api.get<{ settings: SellerSettings }>("/seller/settings")).settings,
    enabled: user?.role === "SELLER",
  });
}

export function useUpdateSellerSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: SellerSettings) =>
      (await api.put<{ settings: SellerSettings }>("/seller/settings", input)).settings,
    onSuccess: (settings) => queryClient.setQueryData(["seller-profile", "settings"], settings),
  });
}