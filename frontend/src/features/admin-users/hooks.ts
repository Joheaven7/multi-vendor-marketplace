"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { adminUsersApi } from "./api";
import type { AdminUserQuery, UserAction } from "./types";

export const adminUserKeys = {
  all: ["admin", "users"] as const,
  list: (query: AdminUserQuery) => ["admin", "users", query] as const,
};

export function useAdminUsers(query: AdminUserQuery) {
  return useQuery({
    queryKey: adminUserKeys.list(query),
    queryFn: () => adminUsersApi.list(query),
    placeholderData: keepPreviousData,
  });
}

export function useUserAction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: UserAction }) => adminUsersApi.act(id, action),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: adminUserKeys.all }),
  });
}
