import { z } from "zod";
import { PAYMENT_METHODS } from "../models/Payment";
import { SIMULATED_OUTCOMES } from "../services/payments";
import { objectIdSchema } from "./common.validator";

export const checkoutQuerySchema = z.object({
  addressId: z.preprocess((value) => (value === "" ? undefined : value), objectIdSchema.optional()),
});

export const checkoutSchema = z.object({
  addressId: objectIdSchema,
  method: z.enum(PAYMENT_METHODS, { error: "Choose a payment method" }),
  /** The total the customer saw, in whole ETB. */
  expectedTotal: z.number().int("Total must be a whole number").min(0),
  simulate: z.enum(SIMULATED_OUTCOMES).optional(),
});

export type CheckoutInput = z.infer<typeof checkoutSchema>;