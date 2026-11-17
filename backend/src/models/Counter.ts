import { Schema, model } from "mongoose";

/** A tiny helper collection that hands out sequential numbers (see services/orders/order-number.ts). */
export interface ICounter {
  key: string;
  /** The last number that was handed out. */
  seq: number;
}

const counterSchema = new Schema<ICounter>({
  key: { type: String, required: true, unique: true },
  seq: { type: Number, required: true, default: 0 },
});

export const Counter = model<ICounter>("Counter", counterSchema);