import { api } from "@/lib/api-client";
import type { CustomerOrder, OrderListItem, PaginationMeta } from "./types";

export const ordersApi = {
  list: (page: number) =>
    api.get<{ items: OrderListItem[]; pagination: PaginationMeta }>(`/orders?page=${page}&limit=10`),

  get: (id: string) => api.get<{ order: CustomerOrder }>(`/orders/${id}`),

  /** Cancels one seller's part of an order. Returns the whole order again. */
  cancel: (sellerOrderId: string, reason?: string) =>
    api.post<{ order: CustomerOrder }>(`/seller-orders/${sellerOrderId}/cancel`, reason ? { reason } : {}),
};