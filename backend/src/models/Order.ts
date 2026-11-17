import { Schema, model, type Types } from "mongoose";
import { wholeEtb } from "./money";
import { ORDER_STATUSES, type OrderStatus } from "./order-types";

/** A copy of the delivery address at the time of purchase. Later edits to the address book do not change it. */
export interface IShippingAddress {
  fullName: string;
  phone: string;
  region: string;
  city: string;
  subcity?: string;
  details?: string;
}

/** The parent order: what the customer sees as one purchase. */
export interface IOrder {
  /** e.g. "1001". Its seller orders are "1001-A", "1001-B"... */
  orderNumber: string;
  user: Types.ObjectId;
  payment: Types.ObjectId;
  shippingAddress: IShippingAddress;
  currency: "ETB";
  subtotal: number;
  deliveryTotal: number;
  total: number;
  /** Derived from the seller orders and stored here for fast lists. */
  status: OrderStatus;
  placedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const shippingAddressSchema = new Schema<IShippingAddress>(
  {
    fullName: { type: String, required: true },
    phone: { type: String, required: true },
    region: { type: String, required: true },
    city: { type: String, required: true },
    subcity: { type: String },
    details: { type: String },
  },
  { _id: false },
);

const orderSchema = new Schema<IOrder>(
  {
    orderNumber: { type: String, required: true, unique: true },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    // One payment pays for exactly one order.
    payment: { type: Schema.Types.ObjectId, ref: "Payment", required: true, unique: true },
    shippingAddress: { type: shippingAddressSchema, required: true },
    currency: { type: String, enum: ["ETB"], default: "ETB" },
    subtotal: wholeEtb,
    deliveryTotal: wholeEtb,
    total: wholeEtb,
    status: { type: String, enum: ORDER_STATUSES, default: "PENDING" },
    placedAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);

// A customer's order history, newest first.
orderSchema.index({ user: 1, placedAt: -1 });
// The admin's order list.
orderSchema.index({ status: 1, placedAt: -1 });

export const Order = model<IOrder>("Order", orderSchema);