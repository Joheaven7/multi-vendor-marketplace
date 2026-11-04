import { z } from "zod";
import { MAX_QUANTITY_PER_LINE } from "../constants/limits";
import { objectIdSchema } from "./common.validator";

const quantity = z
  .number()
  .int("Quantity must be a whole number")
  .min(1, "Quantity must be at least 1")
  .max(MAX_QUANTITY_PER_LINE, `You can order at most ${MAX_QUANTITY_PER_LINE} of one item at a time`);

export const addToCartSchema = z.object({
  variantId: objectIdSchema,
  quantity: quantity.default(1),
});

export const updateCartItemSchema = z.object({ quantity });

export type AddToCartInput = z.infer<typeof addToCartSchema>;