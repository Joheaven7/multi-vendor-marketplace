import type { OrderStatus } from "@/features/orders/types";
import type { SellerStatusFilter } from "./types";

/** The button for each change the server may allow. */
export const ACTION_LABEL: Partial<Record<OrderStatus, string>> = {
  CONFIRMED: "Confirm order",
  PROCESSING: "Start preparing",
  SHIPPED: "Mark as shipped",
  DELIVERED: "Mark as delivered",
};

/** What the seller needs to do next, for an order in this status. */
export const WAITING_HINT: Partial<Record<OrderStatus, string>> = {
  PENDING: "Confirm this order",
  CONFIRMED: "Start preparing",
  PROCESSING: "Ship it",
  SHIPPED: "Mark as delivered when it arrives",
};

export const TABS: { value: "" | SellerStatusFilter; label: string; count: "ALL" | SellerStatusFilter }[] = [
  { value: "", label: "All", count: "ALL" },
  { value: "PENDING", label: "Pending", count: "PENDING" },
  { value: "CONFIRMED", label: "Confirmed", count: "CONFIRMED" },
  { value: "PROCESSING", label: "Processing", count: "PROCESSING" },
  { value: "SHIPPED", label: "Shipped", count: "SHIPPED" },
  { value: "DELIVERED", label: "Delivered", count: "DELIVERED" },
  { value: "CANCELLED", label: "Cancelled", count: "CANCELLED" },
];

export const isSellerStatusFilter = (value: string | null): value is SellerStatusFilter =>
  TABS.some((tab) => tab.value !== "" && tab.value === value);