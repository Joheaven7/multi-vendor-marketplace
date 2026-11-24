import { api } from "@/lib/api-client";
import type { OrderStatus } from "@/features/orders/types";
import type { AdminOrderDetail, AdminOrderList, AdminOrderQuery } from "./types";

export const adminOrdersApi = {
  list: ({ status, search, sellerId, page }: AdminOrderQuery) => {
    const params = new URLSearchParams({ page: String(page), limit: "10" });
    if (status) params.set("status", status);
    if (search) params.set("search", search);
    if (sellerId) params.set("sellerId", sellerId);
    return api.get<AdminOrderList>(`/admin/orders?${params.toString()}`);
  },

  get: (orderId: string) => api.get<{ order: AdminOrderDetail }>(`/admin/orders/${orderId}`),

  /** Cancelling needs a note (the reason). Returns the whole order again. */
  updateStatus: (sellerOrderId: string, status: OrderStatus, note?: string) =>
    api.patch<{ order: AdminOrderDetail }>(
      `/admin/seller-orders/${sellerOrderId}/status`,
      note ? { status, note } : { status },
    ),
};