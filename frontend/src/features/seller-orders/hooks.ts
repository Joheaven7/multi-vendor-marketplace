"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCurrentUser } from "@/features/auth/hooks";
import type { OrderStatus } from "@/features/orders/types";
import { ApiError } from "@/lib/api-client";
import { sellerOrdersApi } from "./api";
import type { SellerOrderQuery } from "./types";

export const sellerOrderKeys = {
  list: (query: SellerOrderQuery) => ["seller-orders", "list", query] as const,
  detail: (id: string) => ["seller-orders", "detail", id] as const,
};

/** Whether the server refused because the store is not active (suspended or pending). */
export const isStoreInactive = (error: unknown) => error instanceof ApiError && error.code === "SELLER_NOT_ACTIVE";

function useIsSeller() {
  const { data: user } = useCurrentUser();
  return user?.role === "SELLER";
}

const noRetryWhenRefused = (count: number, error: unknown) =>
  !(error instanceof ApiError && ["NOT_FOUND", "SELLER_NOT_ACTIVE"].includes(error.code)) && count < 2;

export function useSellerOrders(query: SellerOrderQuery) {
  const enabled = useIsSeller();

  return useQuery({
    queryKey: sellerOrderKeys.list(query),
    queryFn: () => sellerOrdersApi.list(query),
    enabled,
    // Keep showing the previous list while a new tab or page loads.
    placeholderData: keepPreviousData,
    // New orders arrive while the seller has another tab open.
    refetchOnWindowFocus: true,
    retry: noRetryWhenRefused,
  });
}

export function useSellerOrder(id: string) {
  const enabled = useIsSeller();

  return useQuery({
    queryKey: sellerOrderKeys.detail(id),
    queryFn: async () => (await sellerOrdersApi.get(id)).order,
    enabled,
    refetchOnWindowFocus: true,
    retry: noRetryWhenRefused,
  });
}

export function useUpdateOrderStatus() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, status, note }: { id: string; status: OrderStatus; note?: string }) =>
      sellerOrdersApi.updateStatus(id, status, note),
    onSuccess: ({ order }) => {
      queryClient.setQueryData(sellerOrderKeys.detail(order.id), order);
      // The tab counts and the rows change too.
      void queryClient.invalidateQueries({ queryKey: ["seller-orders", "list"] });
    },
  });
}