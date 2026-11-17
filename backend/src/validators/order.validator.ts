import { z } from "zod";
import { ORDER_STATUSES } from "../models/order-types";
import { paginationQuerySchema } from "./common.validator";

/** FAILED is left out on purpose: a failed payment never counts as an order. */
export const VISIBLE_ORDER_STATUSES = [
  "PENDING",
  "CONFIRMED",
  "PROCESSING",
  "SHIPPED",
  "DELIVERED",
  "CANCELLED",
] as const;
export type VisibleOrderStatus = (typeof VISIBLE_ORDER_STATUSES)[number];

const blankToUndefined = (value: unknown) => (value === "" ? undefined : value);

export const customerOrderListQuerySchema = paginationQuerySchema;

export const sellerOrderListQuerySchema = paginationQuerySchema.extend({
  status: z.preprocess(blankToUndefined, z.enum(VISIBLE_ORDER_STATUSES).optional()),
  /** Matches part of an order number, e.g. "1001" or "1001-A". */
  search: z.preprocess(blankToUndefined, z.string().trim().max(30).optional()),
});

export type CustomerOrderListQuery = z.output<typeof customerOrderListQuerySchema>;
export type SellerOrderListQuery = z.output<typeof sellerOrderListQuerySchema>;

/** A short message shown in the customer's timeline, for example "Handed to the courier, call 0911…". */
const optionalNote = z.preprocess(blankToUndefined, z.string().trim().max(300, "At most 300 characters").optional());

/**
 * Any real status is accepted here, so that a change a seller may not make (such as cancelling)
 * is answered by the state machine with a clear 403 or 409 rather than a vague validation error.
 */
export const sellerStatusSchema = z.object({
  status: z.enum(ORDER_STATUSES, { error: "Choose a valid status" }),
  note: optionalNote,
});

export const cancelOrderSchema = z.preprocess(
  (value) => value ?? {},
  z.object({ reason: optionalNote }),
);

export type SellerStatusInput = z.output<typeof sellerStatusSchema>;