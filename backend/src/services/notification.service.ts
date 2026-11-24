import type { ClientSession, Types } from "mongoose";
import { Notification, type NotificationType } from "../models/Notification";
import type { ProductStatus } from "../models/Product";
import { Seller, type SellerStatus } from "../models/Seller";
import { User } from "../models/User";
import { AppError } from "../utils/AppError";
import { logger } from "../utils/logger";
import { buildPaginationMeta, getSkip } from "../utils/pagination";
import type { NotificationListQuery } from "../validators/notification.validator";

/* -------------------------------------------------------------------------- */
/*  Creating                                                                   */
/* -------------------------------------------------------------------------- */

export type NotificationInput = {
  user: Types.ObjectId | string;
  type: NotificationType;
  title: string;
  message: string;
  link?: string;
  /** One per event and person. Telling someone about the same event twice does nothing. */
  dedupeKey: string;
};

/**
 * Notifies one person. Pass the session when this runs inside a transaction: the notification is
 * then created, or not, together with the event itself. It is an upsert on (person, dedupeKey), so
 * repeating the call is harmless and cannot fail on a duplicate.
 */
export async function notify(input: NotificationInput, session?: ClientSession): Promise<void> {
  await Notification.updateOne(
    { user: input.user, dedupeKey: input.dedupeKey },
    {
      $setOnInsert: {
        type: input.type,
        title: input.title,
        message: input.message,
        ...(input.link ? { link: input.link } : {}),
      },
    },
    { upsert: true, session },
  );
}

/** For events outside a transaction: a failed notification must never break the real action. */
export async function safeNotify(input: NotificationInput): Promise<void> {
  try {
    await notify(input);
  } catch (error) {
    logger.warn({ error, type: input.type }, "Could not create a notification");
  }
}

/** Tells every admin. */
export async function safeNotifyAdmins(input: Omit<NotificationInput, "user">): Promise<void> {
  try {
    const admins = await User.find({ role: "ADMIN" }).select("_id");
    for (const admin of admins) await notify({ ...input, user: admin._id });
  } catch (error) {
    logger.warn({ error, type: input.type }, "Could not notify the admins");
  }
}

/* -------------------------------------------------------------------------- */
/*  What to say for each event                                                 */
/* -------------------------------------------------------------------------- */

/** The notice for the owner of a store when an admin changes its status. */
export function sellerStatusNotice(from: SellerStatus, to: SellerStatus, reason?: string) {
  if (to === "ACTIVE" && from === "PENDING") {
    return {
      type: "SELLER_APPROVED" as const,
      title: "Your store was approved",
      message: "Welcome to the marketplace! You can now add products and receive orders.",
      link: "/seller/products",
    };
  }
  if (to === "ACTIVE") {
    return {
      type: "SELLER_REACTIVATED" as const,
      title: "Your store is active again",
      message: "Your store was reactivated. You can sell and process orders again.",
      link: "/seller",
    };
  }
  if (to === "REJECTED") {
    return {
      type: "SELLER_REJECTED" as const,
      title: "Your application was not approved",
      message: reason ? `Reason: ${reason}` : "You can fix the details and apply again.",
      link: "/become-seller",
    };
  }
  return {
    type: "SELLER_SUSPENDED" as const,
    title: "Your store was suspended",
    message: reason ? `Reason: ${reason}` : "Contact support for details.",
    link: "/seller",
  };
}

type ProductRef = { id: string; name: string; seller: Types.ObjectId };

/** Tells the seller what an admin decided about their product. Never blocks the moderation itself. */
export async function notifyProductModeration(
  product: ProductRef,
  from: ProductStatus,
  to: ProductStatus,
  reason?: string,
): Promise<void> {
  try {
    const seller = await Seller.findById(product.seller).select("user");
    if (!seller) return;

    const notice =
      to === "REJECTED"
        ? {
            type: "PRODUCT_REJECTED" as const,
            title: `“${product.name}” was not approved`,
            message: reason ? `Reason: ${reason}` : "Please review the product and submit it again.",
            link: `/seller/products/${product.id}/edit`,
          }
        : to === "HIDDEN"
          ? {
              type: "PRODUCT_HIDDEN" as const,
              title: `“${product.name}” was hidden`,
              message: reason ? `Reason: ${reason}` : "It is no longer visible in the shop.",
              link: "/seller/products",
            }
          : to === "PUBLISHED"
            ? {
                type: "PRODUCT_APPROVED" as const,
                title: from === "HIDDEN" ? `“${product.name}” is back on sale` : `“${product.name}” was approved`,
                message: "Customers can find it in the shop.",
                link: "/seller/products",
              }
            : null;
    if (!notice) return;

    await notify({ user: seller.user, ...notice, dedupeKey: `product-${to.toLowerCase()}:${product.id}:${Date.now()}` });
  } catch (error) {
    logger.warn({ error }, "Could not notify the seller about a product decision");
  }
}

/** Tells the admins that a product is waiting for review. */
export async function notifyProductSubmitted(product: ProductRef): Promise<void> {
  try {
    const seller = await Seller.findById(product.seller).select("storeName");
    await safeNotifyAdmins({
      type: "PRODUCT_SUBMITTED",
      title: "A product is waiting for review",
      message: `${seller?.storeName ?? "A seller"} submitted “${product.name}”.`,
      link: "/admin/products",
      dedupeKey: `product-submitted:${product.id}:${Date.now()}`,
    });
  } catch (error) {
    logger.warn({ error }, "Could not notify the admins about a submitted product");
  }
}

/* -------------------------------------------------------------------------- */
/*  Reading                                                                    */
/* -------------------------------------------------------------------------- */

export type NotificationDTO = {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  link?: string;
  read: boolean;
  createdAt: Date;
};

export async function getUnreadCount(userId: string): Promise<number> {
  return Notification.countDocuments({ user: userId, readAt: null });
}

export async function listNotifications(userId: string, query: NotificationListQuery) {
  const { page, limit, unread } = query;

  const filter: Record<string, unknown> = { user: userId };
  if (unread) filter.readAt = null;

  const [notifications, total, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1, _id: -1 }).skip(getSkip(page, limit)).limit(limit),
    Notification.countDocuments(filter),
    getUnreadCount(userId),
  ]);

  const items: NotificationDTO[] = notifications.map((notification) => ({
    id: notification.id,
    type: notification.type,
    title: notification.title,
    message: notification.message,
    link: notification.link,
    read: Boolean(notification.readAt),
    createdAt: notification.createdAt,
  }));

  return { items, unreadCount, pagination: buildPaginationMeta(page, limit, total) };
}

/** Marking something as read twice is fine. Someone else's notification is "not found". */
export async function markRead(userId: string, notificationId: string): Promise<void> {
  const notification = await Notification.findOne({ _id: notificationId, user: userId });
  if (!notification) throw AppError.notFound("Notification not found");

  if (!notification.readAt) {
    notification.readAt = new Date();
    await notification.save();
  }
}

export async function markAllRead(userId: string): Promise<number> {
  const result = await Notification.updateMany({ user: userId, readAt: null }, { $set: { readAt: new Date() } });
  return result.modifiedCount;
}