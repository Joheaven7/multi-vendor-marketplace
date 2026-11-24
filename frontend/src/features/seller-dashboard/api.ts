import { api } from "@/lib/api-client";
import type { EarningsQuery, SellerDashboard, SellerEarnings } from "./types";

export const sellerDashboardApi = {
  dashboard: (days: number) => api.get<{ dashboard: SellerDashboard }>(`/seller/dashboard?days=${days}`),

  earnings: ({ status, page }: EarningsQuery) => {
    const params = new URLSearchParams({ page: String(page), limit: "10" });
    if (status) params.set("status", status);
    return api.get<SellerEarnings>(`/seller/earnings?${params.toString()}`);
  },
};