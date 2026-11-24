import { z } from "zod";
import { ORDER_STATUSES } from "../models/order-types";
import { objectIdSchema, paginationQuerySchema } from "./common.validator";

const blankToUndefined = (value: unknown) => (value === "" ? undefined : value);

export const adminOrderListQuerySchema = paginationQuerySchema.extend({
  /** Admins can see every status, failed payments included. */
  status: z.preprocess(blankToUndefined, z.enum(ORDER_STATUSES).optional()),
  sellerId: z.preprocess(blankToUndefined, objectIdSchema.optional()),
  /** Matches part of an order number, e.g. "1001" or "1001-A". */
  search: z.preprocess(blankToUndefined, z.string().trim().max(30).optional()),
});

/**
 * What an admin may move an order to. PENDING and FAILED are left out on purpose: they belong to
 * the payment, not to a person's decision. Impossible steps are still refused by the state machine.
 */
export const ADMIN_TARGET_STATUSES = ["CONFIRMED", "PROCESSING", "SHIPPED", "DELIVERED", "CANCELLED"] as const;

export const adminStatusSchema = z
  .object({
    status: z.enum(ADMIN_TARGET_STATUSES, { error: "Choose a valid status" }),
    note: z.preprocess(blankToUndefined, z.string().trim().max(300, "At most 300 characters").optional()),
  })
  // An admin cancelling someone's order must say why. The reason is kept in the order's history.
  .refine((value) => value.status !== "CANCELLED" || Boolean(value.note), {
    message: "Write the reason for cancelling",
    path: ["note"],
  });

export type AdminOrderListQuery = z.output<typeof adminOrderListQuerySchema>;
export type AdminStatusInput = z.output<typeof adminStatusSchema>;