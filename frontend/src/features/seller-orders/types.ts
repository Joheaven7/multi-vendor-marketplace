import type { PaymentMethod } from "@/features/checkout/types";
import type { OrderItem, OrderStatus, PaginationMeta, TimelineEntry } from "@/features/orders/types";

/** The statuses a seller can filter by. A failed payment never counts as an order. */
export type SellerStatusFilter = "PENDING" | "CONFIRMED" | "PROCESSING" | "SHIPPED" | "DELIVERED" | "CANCELLED";

export type SellerOrderCounts = Record<"ALL" | SellerStatusFilter, number>;

export type SellerOrderListItem = {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  placedAt: string;
  recipientName: string;
  city: string;
  itemCount: number;
  total: number;
  youEarn: number;
  /** The changes the server allows next. Empty once the order is finished. */
  nextActions: OrderStatus[];
};

export type SellerOrderList = {
  items: SellerOrderListItem[];
  pagination: PaginationMeta;
  counts: SellerOrderCounts;
};

export type SellerOrderItem = OrderItem & { sku?: string };

export type SellerOrderDetail = {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  placedAt: string;
  items: SellerOrderItem[];
  recipient: {
    fullName: string;
    phone: string;
    region: string;
    city: string;
    subcity?: string;
    details?: string;
  };
  payment: {
    method: PaymentMethod;
    /** For cash on delivery: what the seller collects for this part. Otherwise 0. */
    cashToCollect: number;
  };
  amounts: {
    subtotal: number;
    deliveryFee: number;
    total: number;
    commissionRatePercent: number;
    commissionAmount: number;
    commissionStatus: "PENDING" | "EARNED" | "CANCELLED" | null;
    youEarn: number;
  };
  timeline: TimelineEntry[];
  cancellationReason?: string;
  nextActions: OrderStatus[];
};

export type SellerOrderQuery = {
  status?: SellerStatusFilter;
  search?: string;
  page: number;
};