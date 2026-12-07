import { api } from "@/lib/api-client";
import type { AdminUser, AdminUserQuery, AdminUsersResponse, UserAction } from "./types";

function toQueryString(params: AdminUserQuery) {
  const qs = new URLSearchParams();
  if (params.role) qs.set("role", params.role);
  if (params.status) qs.set("status", params.status);
  if (params.search) qs.set("search", params.search);
  if (params.page) qs.set("page", String(params.page));
  if (params.limit) qs.set("limit", String(params.limit));
  const value = qs.toString();
  return value ? `?${value}` : "";
}

export const adminUsersApi = {
  list: (query: AdminUserQuery) => api.get<AdminUsersResponse>(`/admin/users${toQueryString(query)}`),
  act: (id: string, action: UserAction) => api.patch<{ user: AdminUser }>(`/admin/users/${id}/${action}`),
};
