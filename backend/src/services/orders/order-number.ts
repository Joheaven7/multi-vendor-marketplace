import type { ClientSession } from "mongoose";
import { Counter } from "../../models/Counter";

export const ORDER_COUNTER_KEY = "order";
export const FIRST_ORDER_NUMBER = 1001;

/**
 * Creates the counter if it does not exist yet. Call this BEFORE starting a transaction:
 * two transactions creating the same document at once would fail.
 */
export async function ensureOrderCounter(): Promise<void> {
  try {
    await Counter.updateOne(
      { key: ORDER_COUNTER_KEY },
      { $setOnInsert: { key: ORDER_COUNTER_KEY, seq: FIRST_ORDER_NUMBER - 1 } },
      { upsert: true },
    );
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) throw error;
  }
}

/**
 * The next parent order number ("1001", "1002", ...). Must run inside a transaction, so that
 * a number is not used up by an order that was rolled back.
 */
export async function allocateOrderNumber(session: ClientSession): Promise<string> {
  const counter = await Counter.findOneAndUpdate(
    { key: ORDER_COUNTER_KEY },
    { $inc: { seq: 1 } },
    { returnDocument: "after", session },
  );
  if (!counter) throw new Error("The order counter is missing. Call ensureOrderCounter() first.");

  return String(counter.seq);
}

/** 0 -> A, 1 -> B ... 25 -> Z, 26 -> AA, 27 -> AB */
export function indexToLetters(index: number): string {
  if (!Number.isInteger(index) || index < 0) {
    throw new RangeError("Seller order index must be a non-negative integer");
  }

  let value = index;
  let letters = "";
  do {
    letters = String.fromCharCode(65 + (value % 26)) + letters;
    value = Math.floor(value / 26) - 1;
  } while (value >= 0);
  return letters;
}

/** "1001" + index 0 -> "1001-A" */
export function sellerOrderNumber(orderNumber: string, index: number): string {
  if (typeof orderNumber !== "string" || orderNumber.trim() === "") {
    throw new RangeError("Order number must be a non-empty string");
  }

  return `${orderNumber}-${indexToLetters(index)}`;
}