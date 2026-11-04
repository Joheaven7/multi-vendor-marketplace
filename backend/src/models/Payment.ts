import { Schema, model, type Types } from "mongoose";

export const PAYMENT_STATUSES = ["PENDING", "PROCESSING", "SUCCESSFUL", "FAILED"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const PAYMENT_METHODS = ["MOCK_CARD", "CASH_ON_DELIVERY"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export interface IPayment {
  user: Types.ObjectId;
  /** The delivery address chosen at checkout. Phase 6 copies it into the order. */
  address: Types.ObjectId;
  /** Whole ETB. Always calculated on the server from the cart. */
  amount: number;
  currency: "ETB";
  method: PaymentMethod;
  provider: string;
  status: PaymentStatus;
  /** Our own reference, e.g. PAY-3F9A1C20B7. */
  reference: string;
  /** The provider's reference for the transaction. */
  providerReference?: string;
  failureReason?: string;
  /** Sent by the browser: repeating a request with the same key never creates a second payment. */
  idempotencyKey: string;
  /** Hash of what the request asked for, to detect a key being reused for something else. */
  requestFingerprint: string;
  /** Set in Phase 6, when the payment becomes an order. */
  order?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const paymentSchema = new Schema<IPayment>(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    address: { type: Schema.Types.ObjectId, ref: "Address", required: true },
    amount: {
      type: Number,
      required: true,
      min: 0,
      validate: { validator: Number.isInteger, message: "Amount must be a whole number of ETB" },
    },
    currency: { type: String, enum: ["ETB"], default: "ETB" },
    method: { type: String, enum: PAYMENT_METHODS, required: true },
    provider: { type: String, required: true },
    status: { type: String, enum: PAYMENT_STATUSES, default: "PENDING" },
    reference: { type: String, required: true, unique: true },
    providerReference: { type: String },
    failureReason: { type: String },
    idempotencyKey: { type: String, required: true },
    requestFingerprint: { type: String, required: true },
    order: { type: Schema.Types.ObjectId, ref: "Order" },
  },
  { timestamps: true },
);

// The key is unique per customer. This index is what makes the "claim" in checkout atomic.
paymentSchema.index({ user: 1, idempotencyKey: 1 }, { unique: true });
paymentSchema.index({ user: 1, createdAt: -1 });

export const Payment = model<IPayment>("Payment", paymentSchema);