"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCurrentUser } from "@/features/auth/hooks";
import { ApiError } from "@/lib/api-client";
import { ordersApi } from "./api";

export const orderKeys = {
  all: ["orders"] as const,
  list: (page: number) => ["orders", "list", page] as const,
  detail: (id: string) => ["orders", "detail", id] as const,
};

/** Admin accounts do not place orders, so nothing is loaded for them. */
function useCanLoadOrders() {
  const { data: user } = useCurrentUser();
  return Boolean(user) && user?.role !== "ADMIN";
}

export function useOrders(page: number) {
  const enabled = useCanLoadOrders();

  return useQuery({
    queryKey: orderKeys.list(page),
    queryFn: () => ordersApi.list(page),
    enabled,
    // Keep showing the previous page while the next one loads.
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: true,
  });
}

export function useOrder(id: string) {
  const enabled = useCanLoadOrders();

  return useQuery({
    queryKey: orderKeys.detail(id),
    queryFn: async () => (await ordersApi.get(id)).order,
    enabled,
    // The status can change while the page is open (the seller ships it).
    refetchOnWindowFocus: true,
    // A missing order will not appear by asking again.
    retry: (count, error) => !(error instanceof ApiError && error.code === "NOT_FOUND") && count < 2,
  });
}

export function useCancelSellerOrder() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ sellerOrderId, reason }: { sellerOrderId: string; reason?: string }) =>
      ordersApi.cancel(sellerOrderId, reason),
    onSuccess: ({ order }) => {
      queryClient.setQueryData(orderKeys.detail(order.id), order);
      void queryClient.invalidateQueries({ queryKey: ["orders", "list"] });
      // The stock came back, so product pages should show it.
      void queryClient.invalidateQueries({ queryKey: ["storefront"] });
    },
  });
}