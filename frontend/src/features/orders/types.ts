import type { PaymentMethod, PaymentStatus } from "@/features/checkout/types";

export type OrderStatus =
  | "PENDING"
  | "CONFIRMED"
  | "PROCESSING"
  | "SHIPPED"
  | "DELIVERED"
  | "CANCELLED"
  | "FAILED";

export type TimelineEntry = {
  status: OrderStatus;
  at: string;
  /** Who made the change. Never a user id. */
  actor: "SYSTEM" | "CUSTOMER" | "SELLER" | "ADMIN";
  note?: string;
  /** The name of the person who made the change. Only admins receive it. */
  byName?: string;
};

export type OrderItem = {
  id: string;
  productName: string;
  productSlug: string;
  image: string | null;
  optionSummary: string;
  unitPrice: number;
  discountPercent: number;
  unitFinalPrice: number;
  quantity: number;
  lineTotal: number;
};

export type PaginationMeta = { page: number; limit: number; total: number; totalPages: number };

export type OrderListItem = {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  placedAt: string;
  total: number;
  itemCount: number;
  sellerOrders: { id: string; orderNumber: string; storeName: string; status: OrderStatus }[];
};

export type CustomerSellerOrder = {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  store: { name: string; slug: string };
  items: OrderItem[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  timeline: TimelineEntry[];
  cancellationReason?: string;
  /** Whether the server still allows the customer to cancel this part. */
  canCancel: boolean;
};

export type CustomerOrder = {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  placedAt: string;
  subtotal: number;
  deliveryTotal: number;
  total: number;
  shippingAddress: {
    fullName: string;
    phone: string;
    region: string;
    city: string;
    subcity?: string;
    details?: string;
  };
  payment: { reference: string; status: PaymentStatus; method: PaymentMethod } | null;
  sellerOrders: CustomerSellerOrder[];
};