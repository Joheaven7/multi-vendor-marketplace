import type { OrderActor, OrderStatus } from "../../models/order-types";
import { AppError } from "../../utils/AppError";

/** Every allowed status change (see docs/02-business-rules.md). Anything not listed is rejected. */
export const ORDER_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  PENDING: ["CONFIRMED", "CANCELLED", "FAILED"],
  CONFIRMED: ["PROCESSING", "CANCELLED"],
  PROCESSING: ["SHIPPED"],
  SHIPPED: ["DELIVERED"],
  DELIVERED: [],
  CANCELLED: [],
  FAILED: [],
};

type Step = readonly [from: OrderStatus, to: OrderStatus];

/** Which of those changes each kind of actor may make. Admins may make any valid one. */
const ACTOR_STEPS: Record<Exclude<OrderActor, "ADMIN">, readonly Step[]> = {
  // Payment results, and releasing reservations that were never paid.
  SYSTEM: [
    ["PENDING", "CONFIRMED"],
    ["PENDING", "FAILED"],
    ["PENDING", "CANCELLED"],
  ],
  // A customer can change their mind until the seller starts preparing the order.
  CUSTOMER: [
    ["PENDING", "CANCELLED"],
    ["CONFIRMED", "CANCELLED"],
  ],
  // Sellers confirm cash-on-delivery orders and then move their own orders forward.
  SELLER: [
    ["PENDING", "CONFIRMED"],
    ["CONFIRMED", "PROCESSING"],
    ["PROCESSING", "SHIPPED"],
    ["SHIPPED", "DELIVERED"],
  ],
};

export function isValidTransition(from: OrderStatus, to: OrderStatus): boolean {
  return ORDER_TRANSITIONS[from].includes(to);
}

export function isTerminalStatus(status: OrderStatus): boolean {
  return ORDER_TRANSITIONS[status].length === 0;
}

/** Cancelled and failed orders give their reserved stock back. */
export function releasesStock(to: OrderStatus): boolean {
  return to === "CANCELLED" || to === "FAILED";
}

export function canActorTransition(actor: OrderActor, from: OrderStatus, to: OrderStatus): boolean {
  if (!isValidTransition(from, to)) return false;
  if (actor === "ADMIN") return true;
  return ACTOR_STEPS[actor].some(([stepFrom, stepTo]) => stepFrom === from && stepTo === to);
}

export function assertValidTransition(from: OrderStatus, to: OrderStatus): void {
  if (!isValidTransition(from, to)) {
    throw new AppError(409, "INVALID_TRANSITION", `Cannot change an order from ${from} to ${to}`);
  }
}

/** Rejects impossible changes (409) first, then changes this actor is not allowed to make (403). */
export function assertActorMayTransition(actor: OrderActor, from: OrderStatus, to: OrderStatus): void {
  assertValidTransition(from, to);
  if (!canActorTransition(actor, from, to)) {
    throw new AppError(403, "TRANSITION_NOT_ALLOWED", `You cannot change an order from ${from} to ${to}`);
  }
}

const PROGRESS: Partial<Record<OrderStatus, number>> = {
  PENDING: 0,
  CONFIRMED: 1,
  PROCESSING: 2,
  SHIPPED: 3,
  DELIVERED: 4,
};

/**
 * The status of the parent order, from the statuses of its seller orders:
 * the least advanced one that is still active. Cancelled and failed seller orders are ignored
 * unless every seller order is cancelled or failed.
 */
export function deriveOrderStatus(sellerStatuses: readonly OrderStatus[]): OrderStatus {
  if (sellerStatuses.length === 0) throw new Error("An order needs at least one seller order");

  const active = sellerStatuses.filter((status) => status !== "CANCELLED" && status !== "FAILED");
  if (active.length === 0) {
    return sellerStatuses.every((status) => status === "FAILED") ? "FAILED" : "CANCELLED";
  }

  return active.reduce((least, status) => ((PROGRESS[status] ?? 0) < (PROGRESS[least] ?? 0) ? status : least));
}