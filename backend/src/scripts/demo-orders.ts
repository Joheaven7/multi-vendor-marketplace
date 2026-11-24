import { randomUUID } from "crypto";
import { Types } from "mongoose";
import { Address } from "../models/Address";
import { Commission } from "../models/Commission";
import { Order } from "../models/Order";
import { OrderItem } from "../models/OrderItem";
import type { OrderStatus } from "../models/order-types";
import { Payment } from "../models/Payment";
import { Product } from "../models/Product";
import { ProductVariant } from "../models/ProductVariant";
import { Seller } from "../models/Seller";
import { SellerOrder } from "../models/SellerOrder";
import { User } from "../models/User";
import { addItem, clearCart, loadCartView } from "../services/cart.service";
import { checkout } from "../services/checkout.service";
import { transitionSellerOrder } from "../services/orders/order.service";
import { DEMO_CUSTOMER, DEMO_SELLERS } from "./demo-data";

/**
 * Sample orders for the demo customer. Every order is placed through the real services (cart,
 * checkout, payment provider, seller transitions), so stock, commissions, history and totals are
 * exactly what a real purchase would produce. Only the dates are moved back in time afterwards,
 * so the dashboards and charts have a history to show.
 */

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

type Outcome =
  | "DELIVERED" // placed, prepared, shipped and delivered
  | "PARTIAL" // the first seller delivered, the others have only shipped
  | "SHIPPED"
  | "PROCESSING"
  | "CONFIRMED" // paid by card, waiting for the seller
  | "COD_PENDING" // cash on delivery, waiting for the seller to confirm
  | "CANCELLED" // cancelled by the customer
  | "FAILED"; // the card was declined

type Plan = { outcome: Outcome; daysAgo: number; sellers: 1 | 2 };

const delivered = (daysAgo: number, sellers: 1 | 2): Plan => ({ outcome: "DELIVERED", daysAgo, sellers });

const PLAN: Plan[] = [
  // The bulk of the history: delivered orders, oldest first.
  delivered(44, 1),
  delivered(41, 2),
  delivered(38, 1),
  delivered(35, 1),
  delivered(31, 2),
  delivered(28, 1),
  delivered(25, 1),
  delivered(22, 2),
  delivered(19, 1),
  delivered(16, 1),
  delivered(13, 2),
  delivered(10, 1),
  delivered(8, 1),
  // Cancelled by the customer.
  { outcome: "CANCELLED", daysAgo: 20, sellers: 1 },
  { outcome: "CANCELLED", daysAgo: 7, sellers: 2 },
  // On their way.
  { outcome: "PARTIAL", daysAgo: 6, sellers: 2 },
  { outcome: "SHIPPED", daysAgo: 5, sellers: 1 },
  { outcome: "SHIPPED", daysAgo: 4, sellers: 2 },
  { outcome: "PROCESSING", daysAgo: 3, sellers: 1 },
  { outcome: "PROCESSING", daysAgo: 2, sellers: 2 },
  // Fresh orders waiting for the sellers.
  { outcome: "CONFIRMED", daysAgo: 2, sellers: 1 },
  { outcome: "CONFIRMED", daysAgo: 1, sellers: 2 },
  { outcome: "CONFIRMED", daysAgo: 0, sellers: 1 },
  { outcome: "COD_PENDING", daysAgo: 1, sellers: 1 },
  { outcome: "COD_PENDING", daysAgo: 0, sellers: 2 },
  // A declined card, which only the admin ever sees.
  { outcome: "FAILED", daysAgo: 2, sellers: 1 },
];

/** What the seller does after the payment, for each kind of order. */
const SELLER_STEPS: Partial<Record<Outcome, OrderStatus[]>> = {
  DELIVERED: ["PROCESSING", "SHIPPED", "DELIVERED"],
  SHIPPED: ["PROCESSING", "SHIPPED"],
  PROCESSING: ["PROCESSING"],
};

const NOTES: Partial<Record<OrderStatus, string>> = {
  PROCESSING: "Packing your order now.",
  SHIPPED: "Handed to the courier. We will call before delivery.",
  DELIVERED: "Delivered. Thank you for shopping with us!",
};

/** When each status happened, counted from the moment the order was placed. */
const OFFSET_MS: Record<OrderStatus, number> = {
  PENDING: 0,
  CONFIRMED: 2 * MIN,
  PROCESSING: 5 * HOUR,
  SHIPPED: 29 * HOUR,
  DELIVERED: 74 * HOUR,
  CANCELLED: 3 * HOUR,
  FAILED: MIN,
};

/** A small seeded random generator, so the demo is the same every time. */
function mulberry32(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Rand = () => number;

function shuffled<T>(items: T[], rand: Rand): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export type DemoOrderResult = {
  /** True when the demo customer already had orders, so nothing was added. */
  skipped: boolean;
  orders: number;
  byStatus: Record<string, number>;
};

type Line = { variantId: string; quantity: number };

/** Picks 1 or 2 sellers and 1 or 2 products from each, among variants with enough stock. */
async function pickLines(rand: Rand, sellerIds: Types.ObjectId[], wantedSellers: number): Promise<Line[]> {
  const publishedIds = (await Product.distinct("_id", {
    seller: { $in: sellerIds },
    status: "PUBLISHED",
    deletedAt: null,
  })) as Types.ObjectId[];

  const variants = await ProductVariant.find({
    seller: { $in: sellerIds },
    product: { $in: publishedIds },
    isActive: true,
    stock: { $gte: 4 },
  });

  const bySeller = new Map<string, typeof variants>();
  for (const variant of variants) {
    const key = variant.seller.toString();
    bySeller.set(key, [...(bySeller.get(key) ?? []), variant]);
  }

  const lines: Line[] = [];
  for (const [, sellerVariants] of shuffled([...bySeller.entries()], rand).slice(0, wantedSellers)) {
    const usedProducts = new Set<string>();
    const howMany = rand() < 0.4 ? 2 : 1;

    for (const variant of shuffled(sellerVariants, rand)) {
      if (usedProducts.has(variant.product.toString())) continue;
      usedProducts.add(variant.product.toString());
      lines.push({ variantId: variant.id, quantity: rand() < 0.3 ? 2 : 1 });
      if (usedProducts.size >= howMany) break;
    }
  }
  if (lines.length === 0) throw new Error("No demo product has enough stock left to build a sample order");
  return lines;
}

/** Moves an order (and everything that belongs to it) back in time. */
async function backdate(orderId: Types.ObjectId, paymentId: string, placedAt: Date, now: Date) {
  const parts = await SellerOrder.find({ order: orderId });

  for (const part of parts) {
    const history = part.statusHistory.map((entry) => ({
      status: entry.status,
      at: new Date(Math.min(placedAt.getTime() + OFFSET_MS[entry.status], now.getTime())),
      actor: entry.actor,
      ...(entry.by ? { by: entry.by } : {}),
      ...(entry.note ? { note: entry.note } : {}),
    }));
    const lastChange = history[history.length - 1].at;

    // The raw collection is used on purpose: Mongoose would overwrite the dates with "now".
    await SellerOrder.collection.updateOne(
      { _id: part._id },
      { $set: { createdAt: placedAt, updatedAt: lastChange, statusHistory: history } },
    );

    const deliveredAt = history.find((entry) => entry.status === "DELIVERED")?.at;
    if (deliveredAt) {
      await Commission.collection.updateOne({ sellerOrder: part._id }, { $set: { earnedAt: deliveredAt } });
    }
  }

  await Order.collection.updateOne({ _id: orderId }, { $set: { placedAt, createdAt: placedAt } });
  await OrderItem.collection.updateMany({ order: orderId }, { $set: { createdAt: placedAt } });
  await Commission.collection.updateMany({ order: orderId }, { $set: { createdAt: placedAt } });
  await Payment.collection.updateOne({ _id: new Types.ObjectId(paymentId) }, { $set: { createdAt: placedAt } });
}

export async function seedDemoOrders(options: { now?: Date } = {}): Promise<DemoOrderResult> {
  const now = options.now ?? new Date();
  const rand = mulberry32(2026);

  const customer = await User.findOne({ email: DEMO_CUSTOMER.email });
  if (!customer) throw new Error("The demo customer does not exist. Run the demo seed first.");

  // Safe to run again: a customer who already has orders is left alone.
  if (await Order.exists({ user: customer._id })) return { skipped: true, orders: 0, byStatus: {} };

  const activeEmails = DEMO_SELLERS.filter((seller) => seller.status === "ACTIVE").map((seller) => seller.owner.email);
  const owners = await User.find({ email: { $in: activeEmails } }).select("_id");
  const sellers = await Seller.find({ user: { $in: owners.map((owner) => owner._id) }, status: "ACTIVE" });
  if (sellers.length < 2) throw new Error("At least two active demo sellers are needed. Run the demo seed first.");
  const sellerIds = sellers.map((seller) => seller._id);
  const ownerBySeller = new Map(sellers.map((seller) => [seller.id, seller.user.toString()]));

  let address = await Address.findOne({ user: customer._id, isDefault: true });
  address ??= await Address.create({
    user: customer._id,
    label: "Home",
    fullName: DEMO_CUSTOMER.name,
    phone: "0911223344",
    region: "Oromia",
    city: "Jimma",
    subcity: "Hirmata",
    details: "Near the Hirmata market",
    isDefault: true,
  });

  const buyer = { id: customer.id, name: customer.name, email: customer.email };
  let placed = 0;

  for (const [index, plan] of PLAN.entries()) {
    const placedAt = new Date(now.getTime() - plan.daysAgo * DAY - Math.floor(rand() * 8) * HOUR);

    await clearCart(customer.id);
    for (const line of await pickLines(rand, sellerIds, plan.sellers)) {
      await addItem(customer.id, { variantId: line.variantId, quantity: line.quantity });
    }
    const cart = await loadCartView(customer.id);
    if (!cart.canCheckout) throw new Error(`Sample order ${index + 1}: the cart could not be checked out`);

    const result = await checkout(
      buyer,
      {
        addressId: address.id,
        method: plan.outcome === "COD_PENDING" ? "CASH_ON_DELIVERY" : "MOCK_CARD",
        expectedTotal: cart.total,
        simulate: plan.outcome === "FAILED" ? "failed" : undefined,
      },
      `demo-${String(index).padStart(3, "0")}-${randomUUID()}`,
    );

    const order = await Order.findOne({ payment: result.payment.id });
    if (!order) throw new Error(`Sample order ${index + 1}: checkout did not create an order`);
    const parts = await SellerOrder.find({ order: order._id }).sort({ _id: 1 });

    for (const [partIndex, part] of parts.entries()) {
      const sellerId = part.seller.toString();

      if (plan.outcome === "CANCELLED") {
        await transitionSellerOrder({
          sellerOrderId: part.id,
          to: "CANCELLED",
          actor: "CUSTOMER",
          actorUserId: customer.id,
          scope: { userId: customer.id },
          note: "I ordered the wrong item, sorry.",
        });
        continue;
      }

      // PARTIAL: the first seller finishes the job, the others have only shipped.
      const steps =
        plan.outcome === "PARTIAL" ? SELLER_STEPS[partIndex === 0 ? "DELIVERED" : "SHIPPED"] : SELLER_STEPS[plan.outcome];

      for (const to of steps ?? []) {
        await transitionSellerOrder({
          sellerOrderId: part.id,
          to,
          actor: "SELLER",
          actorUserId: ownerBySeller.get(sellerId),
          scope: { sellerId },
          note: NOTES[to],
        });
      }
    }

    await backdate(order._id, result.payment.id, placedAt, now);
    placed += 1;
  }

  await clearCart(customer.id);

  const rows = await SellerOrder.aggregate<{ _id: string; count: number }>([
    { $match: { user: customer._id } },
    { $group: { _id: "$status", count: { $sum: 1 } } },
  ]);
  return { skipped: false, orders: placed, byStatus: Object.fromEntries(rows.map((row) => [row._id, row.count])) };
}

/**
 * Checks that what the engine produced is consistent. Returns a list of problems (empty when all
 * is well), so the seed doubles as a smoke test of the order engine.
 */
export async function verifyDemoOrders(customerId: string): Promise<string[]> {
  const issues: string[] = [];

  const orders = await Order.find({ user: customerId });
  for (const order of orders) {
    const parts = await SellerOrder.find({ order: order._id });
    if (parts.length === 0) issues.push(`Order ${order.orderNumber} has no seller orders`);

    const sum = parts.reduce((total, part) => total + part.total, 0);
    if (sum !== order.total) {
      issues.push(`Order ${order.orderNumber}: the seller orders add up to ${sum} but the order says ${order.total}`);
    }

    for (const part of parts) {
      const commission = await Commission.findOne({ sellerOrder: part._id });
      const expected =
        part.status === "DELIVERED" ? "EARNED" : part.status === "CANCELLED" || part.status === "FAILED" ? "CANCELLED" : "PENDING";
      if (!commission) issues.push(`Seller order ${part.orderNumber} has no commission record`);
      else if (commission.status !== expected) {
        issues.push(`Seller order ${part.orderNumber} is ${part.status} but its commission is ${commission.status}`);
      }
      if (commission && commission.commissionAmount + commission.sellerEarnings !== commission.orderAmount) {
        issues.push(`Seller order ${part.orderNumber}: the commission and the seller's share do not add up`);
      }
    }
  }

  const negative = await ProductVariant.countDocuments({ stock: { $lt: 0 } });
  if (negative > 0) issues.push(`${negative} variant(s) have negative stock`);

  return issues;
}