"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCurrentUser } from "@/features/auth/hooks";
import { addressesApi } from "./api";
import type { AddressInput } from "./types";

export const addressKeys = { all: ["addresses"] as const };

/** Admin accounts have no address book, so nothing is loaded for them. */
export function useAddresses() {
  const { data: user } = useCurrentUser();

  return useQuery({
    queryKey: addressKeys.all,
    queryFn: async () => (await addressesApi.list()).addresses,
    enabled: Boolean(user) && user?.role !== "ADMIN",
  });
}

/** The checkout quote contains the address list too, so it is refreshed along with the book. */
function useRefreshAddresses() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: addressKeys.all }),
      queryClient.invalidateQueries({ queryKey: ["checkout"] }),
    ]);
}

export function useCreateAddress() {
  const refresh = useRefreshAddresses();
  return useMutation({
    mutationFn: async (input: AddressInput) => (await addressesApi.create(input)).address,
    onSettled: refresh,
  });
}

export function useUpdateAddress() {
  const refresh = useRefreshAddresses();
  return useMutation({
    mutationFn: async ({ id, input }: { id: string; input: AddressInput }) =>
      (await addressesApi.update(id, input)).address,
    onSettled: refresh,
  });
}

export function useSetDefaultAddress() {
  const refresh = useRefreshAddresses();
  return useMutation({
    mutationFn: async (id: string) => (await addressesApi.setDefault(id)).address,
    onSettled: refresh,
  });
}

export function useDeleteAddress() {
  const refresh = useRefreshAddresses();
  return useMutation({
    mutationFn: (id: string) => addressesApi.remove(id),
    onSettled: refresh,
  });
}