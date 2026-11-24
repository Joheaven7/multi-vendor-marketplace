"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useCurrentUser } from "@/features/auth/hooks";
import { adminDashboardApi } from "./api";

export function useAdminDashboard(days: number) {
  const { data: user } = useCurrentUser();

  return useQuery({
    queryKey: ["admin-dashboard", days],
    queryFn: async () => (await adminDashboardApi.dashboard(days)).dashboard,
    enabled: user?.role === "ADMIN",
    // The numbers move whenever an order changes, so they are refreshed every time the page opens.
    staleTime: 0,
    refetchOnWindowFocus: true,
    placeholderData: keepPreviousData,
  });
}