
import { api } from "@/lib/api-client";
import type { AdminDashboard } from "./types";

export const adminDashboardApi = {
  dashboard: (days: number) => api.get<{ dashboard: AdminDashboard }>(`/admin/dashboard?days=${days}`),
};