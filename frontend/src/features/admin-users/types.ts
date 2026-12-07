import type { Role, UserStatus } from "@/features/auth/types";
import type { PaginationMeta } from "@/features/orders/types";

export type AdminUser = {
  id: string;
  name: string;
  email: string;
  phone?: string;
  role: Role;
  status: UserStatus;
  lastLoginAt?: string;
  createdAt: string;
};

export type AdminUsersResponse = {
  items: AdminUser[];
  pagination: PaginationMeta;
};

export type AdminUserQuery = {
  role?: Role;
  status?: UserStatus;
  search?: string;
  page?: number;
  limit?: number;
};

export type UserAction = "suspend" | "reactivate";
