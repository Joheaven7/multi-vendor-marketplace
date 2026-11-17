import type { SchemaTypeOptions } from "mongoose";

/** A required amount of money in whole ETB. Used for every price, total and fee. */
export const wholeEtb: SchemaTypeOptions<number> = {
  type: Number,
  required: true,
  min: 0,
  validate: { validator: Number.isInteger, message: "Must be a whole number of ETB" },
};