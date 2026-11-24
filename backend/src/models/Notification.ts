import { Schema, model, type Types } from "mongoose";

export const NOTIFICATION_TYPES = [
  // customers
  "ORDER_PLACED",
  "ORDER_CONFIRMED",
  "ORDER_SHIPPED",
  "ORDER_DELIVERED",
  "ORDER_CANCELLED",
  // sellers
  "NEW_ORDER",
  "SELLER_ORDER_CANCELLED",
  "LOW_STOCK",
  "PRODUCT_APPROVED",
  "PRODUCT_REJECTED",
  "PRODUCT_HIDDEN",
  "SELLER_APPROVED",
  "SELLER_REJECTED",
  "SELLER_SUSPENDED",
  "SELLER_REACTIVATED",
  // admins
  "SELLER_APPLICATION",
  "PRODUCT_SUBMITTED",
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

/** How long a notification is kept. */
export const NOTIFICATION_TTL_DAYS = 90;

export interface INotification {
  user: Types.ObjectId;
  type: NotificationType;
  title: string;
  message: string;
  /** A page inside the app, for example /dashboard/orders/abc. */
  link?: string;
  /** One per event: the same event can never notify the same person twice. */
  dedupeKey: string;
  readAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const notificationSchema = new Schema<INotification>(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true },
    title: { type: String, required: true, maxlength: 200 },
    message: { type: String, required: true, maxlength: 500 },
    link: { type: String, maxlength: 300 },
    dedupeKey: { type: String, required: true, maxlength: 200 },
    readAt: { type: Date },
  },
  { timestamps: true },
);

// An event notifies a person once. This index is what makes that true even with simultaneous requests.
notificationSchema.index({ user: 1, dedupeKey: 1 }, { unique: true });
// A person's inbox, newest first, and their unread count.
notificationSchema.index({ user: 1, readAt: 1, createdAt: -1 });
// Notifications expire on their own.
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: NOTIFICATION_TTL_DAYS * 24 * 60 * 60 });

export const Notification = model<INotification>("Notification", notificationSchema);