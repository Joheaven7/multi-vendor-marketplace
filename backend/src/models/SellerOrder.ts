import { Schema, model, type Types } from "mongoose";
import { wholeEtb } from "./money";
import { ORDER_ACTORS, ORDER_STATUSES, type OrderActor, type OrderStatus } from "./order-types";

export interface IStatusChange {
  status: OrderStatus;
  at: Date;
  actor: OrderActor;
  /** The user who made the change (not set for the system). */
  by?: Types.ObjectId;
  note?: string;
}

/** One seller's part of a purchase. A seller only ever sees their own seller orders. */
export interface ISellerOrder {
  order: Types.ObjectId;
  /** e.g. "1001-A" */
  orderNumber: string;
  seller: Types.ObjectId;
  /** The customer, copied here so lists need no join. */
  user: Types.ObjectId;
  status: OrderStatus;
  /** Items only, before delivery. */
  subtotal: number;
  deliveryFee: number;
  total: number;
  /** The rate in force when the order was placed. Changing the rate later never changes this. */
  commissionRatePercent: number;
  commissionAmount: number;
  sellerEarnings: number;
  statusHistory: IStatusChange[];
  cancellationReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

const statusChangeSchema = new Schema<IStatusChange>(
  {
    status: { type: String, enum: ORDER_STATUSES, required: true },
    at: { type: Date, default: Date.now },
    actor: { type: String, enum: ORDER_ACTORS, required: true },
    by: { type: Schema.Types.ObjectId, ref: "User" },
    note: { type: String, maxlength: 300 },
  },
  { _id: false },
);

const sellerOrderSchema = new Schema<ISellerOrder>(
  {
    order: { type: Schema.Types.ObjectId, ref: "Order", required: true },
    orderNumber: { type: String, required: true, unique: true },
    seller: { type: Schema.Types.ObjectId, ref: "Seller", required: true },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    status: { type: String, enum: ORDER_STATUSES, default: "PENDING" },
    subtotal: wholeEtb,
    deliveryFee: wholeEtb,
    total: wholeEtb,
    commissionRatePercent: { type: Number, required: true, min: 0, max: 50 },
    commissionAmount: wholeEtb,
    sellerEarnings: wholeEtb,
    statusHistory: { type: [statusChangeSchema], default: [] },
    cancellationReason: { type: String, maxlength: 500 },
  },
  { timestamps: true },
);

// A seller's own order list, filtered by status.
sellerOrderSchema.index({ seller: 1, status: 1, createdAt: -1 });
// Admin orders list and marketplace stats by status/date.
sellerOrderSchema.index({ status: 1, createdAt: -1 });
// A customer's orders, and the seller orders of one parent order.
sellerOrderSchema.index({ user: 1, createdAt: -1 });
sellerOrderSchema.index({ order: 1 });

export const SellerOrder = model<ISellerOrder>("SellerOrder", sellerOrderSchema);