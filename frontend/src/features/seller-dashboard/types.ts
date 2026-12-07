import type { OrderStatus, PaginationMeta } from "@/features/orders/types";

export type ProductStatus = "DRAFT" | "PENDING_REVIEW" | "PUBLISHED" | "REJECTED" | "HIDDEN";

export type SellerDashboard = {
  period: { days: number; from: string; to: string };
  orders: {
    /** Orders that still need the seller: not delivered, not cancelled. */
    toHandle: number;
    open: { PENDING: number; CONFIRMED: number; PROCESSING: number; SHIPPED: number };
  };
  sales: { orders: number; itemsSold: number; amount: number };
  earnings: { earnedInPeriod: number; earnedTotal: number; pending: number };
  catalog: {
    products: Record<ProductStatus, number>;
    lowStock: number;
    outOfStock: number;
    lowStockThreshold: number;
    lowStockItems: {
      variantId: string;
      productName: string;
      optionSummary: string;
      sku: string;
      stock: number;
      lowStockThreshold?: number;
    }[];
  };
  salesByDay: { date: string; orders: number; amount: number }[];
  topProducts: {
    productId: string;
    name: string;
    slug: string;
    image: string | null;
    unitsSold: number;
    amount: number;
  }[];
};

export type EarningStatus = "PENDING" | "EARNED" | "CANCELLED";

export type EarningRecord = {
  id: string;
  orderNumber: string;
  orderStatus: OrderStatus;
  placedAt: string;
  status: EarningStatus;
  itemsAmount: number;
  commissionRatePercent: number;
  commissionAmount: number;
  deliveryFee: number;
  /** What the seller receives: items minus commission, plus the delivery fee. 0 if cancelled. */
  youEarn: number;
  earnedAt: string | null;
};

export type SellerEarnings = {
  totals: {
    earned: { amount: number; count: number };
    pending: { amount: number; count: number };
    cancelled: { count: number };
  };
  items: EarningRecord[];
  pagination: PaginationMeta;
};

export type EarningsQuery = { status?: EarningStatus; page: number };