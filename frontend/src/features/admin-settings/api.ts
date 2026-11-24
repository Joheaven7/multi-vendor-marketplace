import { api } from "@/lib/api-client";
import type { AdminSettings } from "./types";

export const adminSettingsApi = {
  get: () => api.get<{ settings: AdminSettings }>("/admin/settings"),
  update: (settings: AdminSettings) => api.put<{ settings: AdminSettings }>("/admin/settings", settings),
};