import { Types } from "mongoose";
import { Notification } from "../models/Notification";
import { Order } from "../models/Order";
import { OrderItem } from "../models/OrderItem";
import { Product } from "../models/Product";
import { Review } from "../models/Review";
import { Seller } from "../models/Seller";
import { SellerOrder } from "../models/SellerOrder";
import { User } from "../models/User";
import { createReview, replyToReview } from "../services/review.service";
import { DEMO_CUSTOMER, DEMO_SELLERS } from "./demo-data";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

type PlannedReview = { rating: number; title: string; comment: string; reply?: string };

/** One review per delivered product, in the order the products were delivered. */
const REVIEWS: PlannedReview[] = [
  {
    rating: 5,
    title: "Exactly as described",
    comment: "It arrived well packed and the quality is excellent. I would buy from this shop again.",
    reply: "Thank you, Hanna! We are very happy you like it.",
  },
  { rating: 4, title: "Good value", comment: "Nice quality for the price. Delivery took a little longer than I expected." },
  {
    rating: 5,
    title: "Better than the photos",
    comment: "Looks even nicer in real life. It fits perfectly and feels sturdy.",
    reply: "That is lovely to hear. Enjoy it!",
  },
  {
    rating: 3,
    title: "It is fine",
    comment: "The product is okay, but the colour is a little different from the pictures.",
    reply: "Thank you for the honest feedback. Photos can look different on each screen, and we will improve ours.",
  },
  { rating: 5, title: "Perfect gift", comment: "I bought it for my sister and she loved it." },
  { rating: 4, title: "Happy with it", comment: "Does what it should. Packaging could be a little better." },
  { rating: 5, title: "Highly recommended", comment: "Fast confirmation, careful packing and a great product." },
  {
    rating: 2,
    title: "Not what I hoped",
    comment: "The size runs small and a seam came loose after a week.",
    reply: "We are sorry about this. Please contact us and we will make it right.",
  },
  { rating: 4, title: "Solid", comment: "Good materials. I would like more colour choices." },
  { rating: 5, title: "Worth every birr", comment: "I use it every day and it still looks new." },
  { rating: 4, title: "Nice", comment: "Pleasant surprise for the price." },
  { rating: 5, title: "Great seller", comment: "The seller called me before delivery. Everything went smoothly." },
];

export type DemoEngagementResult = { skipped: boolean; reviews: number; replies: number };

/**
 * Real reviews for the demo customer's delivered products, created through the review service so
 * every product rating is genuine, then dated shortly after each delivery. A few get a seller reply.
 */
export async function seedDemoReviews(): Promise<DemoEngagementResult> {
  const customer = await User.findOne({ email: DEMO_CUSTOMER.email });
  if (!customer) throw new Error("The demo customer does not exist. Run the demo seed first.");
  if (await Review.exists({ user: customer._id })) return { skipped: true, reviews: 0, replies: 0 };

  const delivered = await SellerOrder.find({ user: customer._id, status: "DELIVERED" }).sort({ createdAt: 1 });
  if (delivered.length === 0) return { skipped: false, reviews: 0, replies: 0 };

  const items = await OrderItem.find({ sellerOrder: { $in: delivered.map((order) => order._id) } }).sort({ _id: 1 });
  const deliveredAt = new Map(
    delivered.map((order) => [order.id, order.statusHistory.find((entry) => entry.status === "DELIVERED")?.at ?? order.createdAt]),
  );
  const sellers = await Seller.find({ _id: { $in: delivered.map((order) => order.seller) } }).select("user");
  const ownerBySeller = new Map(sellers.map((seller) => [seller.id, seller.user.toString()]));

  const seen = new Set<string>();
  let reviews = 0;
  let replies = 0;

  for (const item of items) {
    if (reviews >= REVIEWS.length) break;
    const productId = item.product.toString();
    if (seen.has(productId)) continue;
    seen.add(productId);

    const plan = REVIEWS[reviews];
    const review = await createReview({ id: customer.id, name: customer.name }, productId, {
      rating: plan.rating,
      title: plan.title,
      comment: plan.comment,
    });
    reviews += 1;

    // The review was written two days after delivery, never in the future.
    const delivery = deliveredAt.get(item.sellerOrder.toString()) ?? new Date();
    const writtenAt = new Date(Math.min(delivery.getTime() + 2 * DAY, Date.now() - HOUR));
    const reviewId = new Types.ObjectId(review.id);
    await Review.collection.updateOne({ _id: reviewId }, { $set: { createdAt: writtenAt, updatedAt: writtenAt } });

    const owner = ownerBySeller.get(item.seller.toString());
    if (plan.reply && owner) {
      await replyToReview({ id: item.seller.toString(), userId: owner }, review.id, plan.reply);
      const repliedAt = new Date(Math.min(writtenAt.getTime() + DAY, Date.now()));
      await Review.collection.updateOne({ _id: reviewId }, { $set: { "reply.repliedAt": repliedAt } });
      replies += 1;
    }
  }

  return { skipped: false, reviews, replies };
}

/** When the thing a notification is about really happened. */
async function whenItHappened(dedupeKey: string, now: Date): Promise<Date | null> {
  const [kind, id] = dedupeKey.split(":");
  const statusAt = async (status: string) =>
    (await SellerOrder.findById(id).select("statusHistory"))?.statusHistory.find((entry) => entry.status === status)?.at ?? null;

  switch (kind) {
    case "order-placed": {
      const order = await Order.findById(id).select("placedAt");
      return order ? new Date(order.placedAt.getTime() + 30 * 1000) : null;
    }
    case "new-order": {
      const part = await SellerOrder.findById(id).select("createdAt");
      return part ? new Date(part.createdAt.getTime() + 60 * 1000) : null;
    }
    case "order-confirmed":
      return statusAt("CONFIRMED");
    case "order-shipped":
      return statusAt("SHIPPED");
    case "order-delivered":
      return statusAt("DELIVERED");
    case "order-cancelled":
    case "seller-order-cancelled":
      return statusAt("CANCELLED");
    case "low-stock":
      return new Date(now.getTime() - 6 * HOUR);
    default:
      return null;
  }
}

/**
 * The notifications were created while the sample orders were being placed, so they are all dated
 * "now". This moves each one to the time of the event it is about, and marks the older ones as read,
 * so the bell shows a believable number of unread ones.
 */
export async function backdateDemoNotifications(now: Date = new Date()): Promise<number> {
  const emails = [DEMO_CUSTOMER.email, ...DEMO_SELLERS.map((seller) => seller.owner.email)];
  const users = await User.find({ email: { $in: emails } }).select("_id");
  const notifications = await Notification.find({ user: { $in: users.map((user) => user._id) } });

  let changed = 0;
  for (const notification of notifications) {
    const when = await whenItHappened(notification.dedupeKey, now);
    if (!when) continue;

    const readAt = when.getTime() < now.getTime() - 4 * DAY ? new Date(when.getTime() + HOUR) : undefined;
    await Notification.collection.updateOne(
      { _id: notification._id },
      { $set: { createdAt: when, updatedAt: when, ...(readAt ? { readAt } : {}) } },
    );
    changed += 1;
  }
  return changed;
}

/** Every product's stored rating must match its visible reviews. Returns the problems found. */
export async function verifyDemoEngagement(): Promise<string[]> {
  const issues: string[] = [];

  const rows = await Review.aggregate<{ _id: Types.ObjectId; count: number; sum: number }>([
    { $match: { isHidden: false } },
    { $group: { _id: "$product", count: { $sum: 1 }, sum: { $sum: "$rating" } } },
  ]);

  for (const row of rows) {
    const product = await Product.findById(row._id).select("name ratingAverage ratingCount");
    if (!product) continue;

    const average = Math.round((row.sum / row.count) * 10) / 10;
    if (product.ratingCount !== row.count || product.ratingAverage !== average) {
      issues.push(
        `${product.name}: stored rating ${product.ratingAverage} (${product.ratingCount}), reviews say ${average} (${row.count})`,
      );
    }
  }
  return issues;
}