import { api } from "@/lib/api-client";
import type { OrderStatus } from "@/features/orders/types";
import type { SellerOrderDetail, SellerOrderList, SellerOrderQuery } from "./types";

export const sellerOrdersApi = {
  list: ({ status, search, page }: SellerOrderQuery) => {
    const params = new URLSearchParams({ page: String(page), limit: "10" });
    if (status) params.set("status", status);
    if (search) params.set("search", search);
    return api.get<SellerOrderList>(`/seller/orders?${params.toString()}`);
  },

  get: (id: string) => api.get<{ order: SellerOrderDetail }>(`/seller/orders/${id}`),

  /** Moves the order forward. Returns the updated order. */
  updateStatus: (id: string, status: OrderStatus, note?: string) =>
    api.patch<{ order: SellerOrderDetail }>(`/seller/orders/${id}/status`, note ? { status, note } : { status }),
};