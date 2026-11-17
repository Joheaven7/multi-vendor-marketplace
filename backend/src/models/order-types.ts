export const ORDER_STATUSES = [
  "PENDING",
  "CONFIRMED",
  "PROCESSING",
  "SHIPPED",
  "DELIVERED",
  "CANCELLED",
  "FAILED",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** Who is making a change to an order. */
export const ORDER_ACTORS = ["SYSTEM", "CUSTOMER", "SELLER", "ADMIN"] as const;
export type OrderActor = (typeof ORDER_ACTORS)[number];

export const COMMISSION_STATUSES = ["PENDING", "EARNED", "CANCELLED"] as const;
export type CommissionStatus = (typeof COMMISSION_STATUSES)[number];