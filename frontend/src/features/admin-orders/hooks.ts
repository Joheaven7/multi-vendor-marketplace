"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCurrentUser } from "@/features/auth/hooks";
import type { OrderStatus } from "@/features/orders/types";
import { ApiError } from "@/lib/api-client";
import { adminOrdersApi } from "./api";
import type { AdminOrderQuery } from "./types";

const retry = (count: number, error: unknown) =>
  !(error instanceof ApiError && error.code === "NOT_FOUND") && count < 2;

function useIsAdmin() {
  const { data: user } = useCurrentUser();
  return user?.role === "ADMIN";
}

export function useAdminOrders(query: AdminOrderQuery) {
  const enabled = useIsAdmin();

  return useQuery({
    queryKey: ["admin-orders", "list", query],
    queryFn: () => adminOrdersApi.list(query),
    enabled,
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: true,
    retry,
  });
}

export function useAdminOrder(orderId: string) {
  const enabled = useIsAdmin();

  return useQuery({
    queryKey: ["admin-orders", "detail", orderId],
    queryFn: async () => (await adminOrdersApi.get(orderId)).order,
    enabled,
    refetchOnWindowFocus: true,
    retry,
  });
}

export function useAdminUpdateStatus() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, status, note }: { id: string; status: OrderStatus; note?: string }) =>
      adminOrdersApi.updateStatus(id, status, note),
    onSuccess: ({ order }) => {
      queryClient.setQueryData(["admin-orders", "detail", order.id], order);
      // The list, the tab counts and the overview numbers all change with an order.
      void queryClient.invalidateQueries({ queryKey: ["admin-orders", "list"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-dashboard"] });
      // The stock came back if the order was cancelled.
      void queryClient.invalidateQueries({ queryKey: ["storefront"] });
    },
  });
}