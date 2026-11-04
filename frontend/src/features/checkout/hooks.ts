"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useCurrentUser } from "@/features/auth/hooks";
import { checkoutApi } from "./api";
import type { PayInput } from "./types";

export const checkoutKeys = { quote: ["checkout", "quote"] as const };

/** The order review. Always fresh: prices and stock matter here. */
export function useQuote() {
  const { data: user } = useCurrentUser();

  return useQuery({
    queryKey: checkoutKeys.quote,
    queryFn: async () => (await checkoutApi.quote()).quote,
    enabled: Boolean(user) && user?.role !== "ADMIN",
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
}

export function usePay() {
  return useMutation({
    mutationFn: ({ input, key }: { input: PayInput; key: string }) => checkoutApi.pay(input, key),
  });
}