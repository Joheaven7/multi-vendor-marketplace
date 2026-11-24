"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useCurrentUser } from "@/features/auth/hooks";
import { isStoreInactive } from "@/features/seller-orders/hooks";
import { sellerDashboardApi } from "./api";
import type { EarningsQuery } from "./types";

/** Asking again will not make a suspended store active. */
const retry = (count: number, error: unknown) => !isStoreInactive(error) && count < 2;

export function useSellerDashboard(days: number) {
  const { data: user } = useCurrentUser();

  return useQuery({
    queryKey: ["seller-dashboard", days],
    queryFn: async () => (await sellerDashboardApi.dashboard(days)).dashboard,
    enabled: user?.role === "SELLER",
    // The numbers move when orders change, so they are always refreshed when the page is opened.
    staleTime: 0,
    refetchOnWindowFocus: true,
    // Keep showing the previous period while the next one loads.
    placeholderData: keepPreviousData,
    retry,
  });
}

export function useSellerEarnings(query: EarningsQuery) {
  const { data: user } = useCurrentUser();

  return useQuery({
    queryKey: ["seller-earnings", query],
    queryFn: () => sellerDashboardApi.earnings(query),
    enabled: user?.role === "SELLER",
    staleTime: 0,
    refetchOnWindowFocus: true,
    placeholderData: keepPreviousData,
    retry,
  });
}