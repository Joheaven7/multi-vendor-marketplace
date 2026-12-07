export type SellerAnalytics = {
  period: { days: number; from: string; to: string };
  totals: { orders: number; itemsSold: number; amount: number };
  salesByDay: { date: string; orders: number; amount: number }[];
  products: {
    productId: string;
    name: string;
    slug: string;
    unitsSold: number;
    revenue: number;
    orders: number;
    stockOnHand: number;
  }[];
};