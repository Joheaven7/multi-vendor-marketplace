import type { PaymentMethod, PaymentStatus } from "@/features/checkout/types";
import type { OrderStatus, PaginationMeta, TimelineEntry } from "@/features/orders/types";

export type AdminOrderCounts = Record<"ALL" | OrderStatus, number>;

export type AdminOrderListItem = {
  id: string;
  /** The parent order the admin opens. */
  orderId: string;
  orderNumber: string;
  parentOrderNumber: string;
  status: OrderStatus;
  placedAt: string;
  seller: { id: string; storeName: string };
  customerName: string;
  city: string;
  total: number;
  commissionAmount: number;
  payment: { method: PaymentMethod; status: PaymentStatus } | null;
};

export type AdminOrderList = {
  items: AdminOrderListItem[];
  pagination: PaginationMeta;
  counts: AdminOrderCounts;
};

export type AdminSellerOrder = {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  seller: { id: string; storeName: string; slug: string };
  items: {
    id: string;
    productName: string;
    optionSummary: string;
    sku: string;
    unitFinalPrice: number;
    quantity: number;
    lineTotal: number;
  }[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  commission: { ratePercent: number; amount: number; status: string | null };
  timeline: TimelineEntry[];
  cancellationReason?: string;
  /** The steps the server allows an admin to take next. */
  nextActions: OrderStatus[];
};

export type AdminOrderDetail = {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  placedAt: string;
  subtotal: number;
  deliveryTotal: number;
  total: number;
  customer: { id: string; name: string; email: string } | null;
  shippingAddress: {
    fullName: string;
    phone: string;
    region: string;
    city: string;
    subcity?: string;
    details?: string;
  };
  payment: {
    reference: string;
    status: PaymentStatus;
    method: PaymentMethod;
    amount: number;
    failureReason?: string;
  } | null;
  sellerOrders: AdminSellerOrder[];
};

export type AdminOrderQuery = {
  status?: OrderStatus;
  search?: string;
  sellerId?: string;
  page: number;
};