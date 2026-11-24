import type { OrderStatus } from "@/features/orders/types";

export type AdminDashboard = {
  period: { days: number; from: string; to: string };
  revenue: { earnedInPeriod: number; earnedTotal: number; expected: number };
  sales: { orders: number; amount: number };
  orders: { open: number; byStatus: Record<OrderStatus, number> };
  people: { totalCustomers: number; newCustomers: number; activeSellers: number; newSellers: number };
  queues: { sellersAwaitingApproval: number; productsAwaitingReview: number; failedPayments: number };
  ordersByDay: { date: string; orders: number; amount: number }[];
  topSellers: {
    sellerId: string;
    storeName: string;
    slug: string;
    orders: number;
    amount: number;
    commission: number;
  }[];
};