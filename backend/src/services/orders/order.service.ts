import { Types, type ClientSession } from "mongoose";
import { Address } from "../../models/Address";
import { Cart } from "../../models/Cart";
import { Commission } from "../../models/Commission";
import { Order } from "../../models/Order";
import { OrderItem } from "../../models/OrderItem";
import type { OrderActor, OrderStatus } from "../../models/order-types";
import { Payment, type PaymentMethod } from "../../models/Payment";
import { Product } from "../../models/Product";
import { ProductVariant } from "../../models/ProductVariant";
import { Seller } from "../../models/Seller";
import { SellerOrder } from "../../models/SellerOrder";
import { AppError } from "../../utils/AppError";
import { runInTransaction } from "../../utils/transaction";
import { buildCartDTO, loadCartEntries } from "../cart.service";
import { calculateCommission } from "../commission.service";
import { claimPayment, recordPaymentResult } from "../payment.service";
import type { ChargeResult } from "../payments";
import { refreshProductStats } from "../product.service";
import type { MarketplaceSettings } from "../settings.service";
import { allocateOrderNumber, sellerOrderNumber } from "./order-number";
import { assertActorMayTransition, deriveOrderStatus, releasesStock } from "./order-state-machine";

/* -------------------------------------------------------------------------- */
/*  Reading                                                                    */
/* -------------------------------------------------------------------------- */

export type OrderSummaryDTO = {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  total: number;
  sellerOrders: {
    id: string;
    orderNumber: string;
    storeName: string;
    status: OrderStatus;
    total: number;
  }[];
};

/** A short description of an order, returned by checkout. Full order screens arrive in Phase 7. */
export async function buildOrderSummary(orderId: Types.ObjectId | string): Promise<OrderSummaryDTO | null> {
  const order = await Order.findById(orderId);
  if (!order) return null;

  const sellerOrders = await SellerOrder.find({ order: order._id }).sort({ _id: 1 });
  const sellers = await Seller.find({ _id: { $in: sellerOrders.map((so) => so.seller) } }).select("storeName");
  const storeNames = new Map(sellers.map((seller) => [seller.id, seller.storeName]));

  return {
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    total: order.total,
    sellerOrders: sellerOrders.map((so) => ({
      id: so.id,
      orderNumber: so.orderNumber,
      storeName: storeNames.get(so.seller.toString()) ?? "Seller",
      status: so.status,
      total: so.total,
    })),
  };
}

/* -------------------------------------------------------------------------- */
/*  Transaction A: place the order and reserve the stock                       */
/* -------------------------------------------------------------------------- */

type PlaceOrderInput = {
  customer: { id: string; name: string; email: string };
  addressId: string;
  method: PaymentMethod;
  expectedTotal: number;
  idempotencyKey: string;
  requestFingerprint: string;
  /** Loaded before the transaction starts, so the delivery fee and commission rate are fixed for this order. */
  settings: MarketplaceSettings;
};

export type PlacedOrder = {
  paymentId: string;
  orderId: string;
  orderNumber: string;
  reference: string;
  amount: number;
};

/**
 * In ONE transaction: re-check the cart, claim the payment, take the stock, and create the parent
 * order, one seller order per seller, the order items and the commission records (all PENDING).
 * If anything fails (a sold-out item, a changed price, a duplicate request), nothing is kept.
 */
export async function placeOrder(input: PlaceOrderInput): Promise<PlacedOrder> {
  const { customer, settings } = input;

  return runInTransaction(async (session) => {
    const address = await Address.findOne({ _id: input.addressId, user: customer.id }).session(session);
    if (!address) throw AppError.notFound("Address not found");

    // The cart is read again inside the transaction, so it matches exactly what is reserved below.
    const { entries } = await loadCartEntries(customer.id, { session, deliveryFee: settings.deliveryFee });
    const cart = buildCartDTO(entries, settings.deliveryFee);

    if (!cart.canCheckout) {
      throw new AppError(409, "CART_NOT_READY", "Your cart is empty or has items that need your attention.");
    }
    if (cart.total !== input.expectedTotal) {
      throw new AppError(409, "PRICE_CHANGED", "The total changed since you reviewed your order.", {
        currentTotal: cart.total,
      });
    }

    // The unique (user, idempotency key) index stops a duplicate request here, before any stock is touched.
    const payment = await claimPayment(
      {
        userId: customer.id,
        addressId: input.addressId,
        amount: cart.total,
        method: input.method,
        idempotencyKey: input.idempotencyKey,
        requestFingerprint: input.requestFingerprint,
      },
      session,
    );

    const entryByVariant = new Map(entries.map((entry) => [entry.line.variantId, entry]));
    const lines = cart.groups.flatMap((group) => group.lines);

    /* 1. Reserve the stock. Each update only succeeds if enough is left, so nobody can oversell. */
    const unavailable: string[] = [];
    for (const line of lines) {
      const reserved = await ProductVariant.findOneAndUpdate(
        { _id: line.variantId, isActive: true, stock: { $gte: line.quantity } },
        { $inc: { stock: -line.quantity } },
        { session, returnDocument: "after" },
      );
      if (!reserved) unavailable.push(line.variantId);
    }
    if (unavailable.length > 0) {
      throw new AppError(409, "STOCK_CHANGED", "Some items are no longer available in the quantity you chose.", {
        variantIds: unavailable,
      });
    }

    const quantityByProduct = new Map<string, number>();
    for (const line of lines) {
      const product = entryByVariant.get(line.variantId)?.product;
      if (product) quantityByProduct.set(product.id, (quantityByProduct.get(product.id) ?? 0) + line.quantity);
    }
    for (const [productId, quantity] of quantityByProduct) {
      await Product.updateOne({ _id: productId }, { $inc: { soldCount: quantity } }, { session });
      await refreshProductStats(productId, session);
    }

    /* 2. The parent order, with a snapshot of the delivery address. */
    const orderNumber = await allocateOrderNumber(session);
    const now = new Date();

    const [order] = await Order.create(
      [
        {
          orderNumber,
          user: customer.id,
          payment: payment._id,
          shippingAddress: {
            fullName: address.fullName,
            phone: address.phone,
            region: address.region,
            city: address.city,
            subcity: address.subcity,
            details: address.details,
          },
          currency: "ETB",
          subtotal: cart.subtotal,
          deliveryTotal: cart.deliveryTotal,
          total: cart.total,
          status: "PENDING",
          placedAt: now,
        },
      ],
      { session },
    );

    /* 3. One seller order per seller, with its items and its commission record. */
    for (const [index, group] of cart.groups.entries()) {
      const commission = calculateCommission(group.subtotal, settings.commissionRatePercent);

      const [sellerOrder] = await SellerOrder.create(
        [
          {
            order: order._id,
            orderNumber: sellerOrderNumber(orderNumber, index),
            seller: new Types.ObjectId(group.seller.id),
            user: customer.id,
            status: "PENDING",
            subtotal: group.subtotal,
            deliveryFee: group.deliveryFee,
            total: group.total,
            commissionRatePercent: commission.ratePercent,
            commissionAmount: commission.commissionAmount,
            sellerEarnings: commission.sellerEarnings,
            statusHistory: [{ status: "PENDING", at: now, actor: "SYSTEM", note: "Order placed" }],
          },
        ],
        { session },
      );

      await OrderItem.create(
        group.lines.map((line) => {
          const entry = entryByVariant.get(line.variantId);
          if (!entry?.variant || !entry.product) throw new Error("A purchasable cart line has no variant or product");

          return {
            order: order._id,
            sellerOrder: sellerOrder._id,
            seller: sellerOrder.seller,
            product: entry.product._id,
            variant: entry.variant._id,
            productName: line.productName,
            productSlug: line.productSlug ?? entry.product.slug,
            image: line.image ?? undefined,
            optionSummary: line.optionSummary,
            sku: entry.variant.sku,
            unitPrice: line.unitPrice,
            discountPercent: line.discountPercent,
            unitFinalPrice: line.unitFinalPrice,
            quantity: line.quantity,
            lineTotal: line.lineTotal,
          };
        }),
        { session, ordered: true },
      );

      await Commission.create(
        [
          {
            sellerOrder: sellerOrder._id,
            order: order._id,
            seller: sellerOrder.seller,
            orderAmount: commission.orderAmount,
            ratePercent: commission.ratePercent,
            commissionAmount: commission.commissionAmount,
            sellerEarnings: commission.sellerEarnings,
            deliveryFee: group.deliveryFee,
            status: "PENDING",
          },
        ],
        { session },
      );
    }

    payment.order = order._id;
    await payment.save({ session });

    return {
      paymentId: payment.id,
      orderId: order.id,
      orderNumber,
      reference: payment.reference,
      amount: payment.amount,
    };
  });
}

/* -------------------------------------------------------------------------- */
/*  Transaction B: apply what the payment provider answered                    */
/* -------------------------------------------------------------------------- */

/**
 * Stores the payment result and moves the order with it, in one transaction:
 *   SUCCESSFUL -> seller orders CONFIRMED, cart emptied
 *   PENDING    -> seller orders stay PENDING (cash on delivery), cart emptied
 *   FAILED     -> seller orders FAILED, stock given back, cart kept
 */
export async function completeCheckout(params: {
  paymentId: string;
  orderId: string;
  userId: string;
  result: ChargeResult;
}): Promise<void> {
  await runInTransaction(async (session) => {
    const payment = await Payment.findById(params.paymentId).session(session);
    if (!payment) throw AppError.notFound("Payment not found");
    // Already settled (for example released as stale while the provider was slow): nothing to apply.
    if (payment.status !== "PROCESSING") return;

    await recordPaymentResult(payment, params.result, session);

    const sellerOrders = await SellerOrder.find({ order: params.orderId }).session(session);

    if (params.result.status === "SUCCESSFUL") {
      for (const sellerOrder of sellerOrders) {
        await applyTransition(session, {
          sellerOrderId: sellerOrder.id,
          to: "CONFIRMED",
          actor: "SYSTEM",
          note: "Payment received",
        });
      }
    } else if (params.result.status === "FAILED") {
      for (const sellerOrder of sellerOrders) {
        await applyTransition(session, {
          sellerOrderId: sellerOrder.id,
          to: "FAILED",
          actor: "SYSTEM",
          note: params.result.failureReason ?? "Payment failed",
        });
      }
    }

    if (params.result.status !== "FAILED") {
      // Remove only what was ordered. Anything added to the cart in the meantime stays.
      const items = await OrderItem.find({ order: params.orderId }).select("variant").session(session);
      await Cart.updateOne(
        { user: params.userId },
        { $pull: { items: { variant: { $in: items.map((item) => item.variant) } } } } as never,
        { session },
      );
    }
  });
}

/* -------------------------------------------------------------------------- */
/*  Changing the status of a seller order                                      */
/* -------------------------------------------------------------------------- */

export type TransitionParams = {
  sellerOrderId: string;
  to: OrderStatus;
  actor: OrderActor;
  /** The user making the change (not set for the system). */
  actorUserId?: string;
  /**
   * Ownership: a seller's changes pass their own seller id, a customer's pass their own user id.
   * An order outside the scope is "not found", whatever id was supplied.
   */
  scope?: { sellerId?: string; userId?: string };
  note?: string;
};

export type SellerOrderResult = { id: string; orderNumber: string; status: OrderStatus };

/** Gives the stock of a seller order back (cancelled or failed). */
async function restock(session: ClientSession, sellerOrderId: Types.ObjectId) {
  const items = await OrderItem.find({ sellerOrder: sellerOrderId }).session(session);
  const productIds = new Set<string>();

  for (const item of items) {
    await ProductVariant.updateOne({ _id: item.variant }, { $inc: { stock: item.quantity } }, { session });
    await Product.updateOne({ _id: item.product }, { $inc: { soldCount: -item.quantity } }, { session });
    productIds.add(item.product.toString());
  }
  for (const productId of productIds) await refreshProductStats(productId, session);
}

async function updateCommission(session: ClientSession, sellerOrderId: Types.ObjectId, to: OrderStatus) {
  if (to === "DELIVERED") {
    await Commission.updateOne({ sellerOrder: sellerOrderId }, { $set: { status: "EARNED", earnedAt: new Date() } }, { session });
  } else if (releasesStock(to)) {
    await Commission.updateOne({ sellerOrder: sellerOrderId }, { $set: { status: "CANCELLED" } }, { session });
  }
}

/** The parent order's status always follows its seller orders. */
async function refreshOrderStatus(session: ClientSession, orderId: Types.ObjectId) {
  const siblings = await SellerOrder.find({ order: orderId }).select("status").session(session);
  const status = deriveOrderStatus(siblings.map((sibling) => sibling.status));
  await Order.updateOne({ _id: orderId, status: { $ne: status } }, { $set: { status } }, { session });
}

/**
 * The single place where a seller order changes status: checks the state machine and who may
 * do it, records the history, gives stock back, settles the commission and updates the parent.
 */
async function applyTransition(session: ClientSession, params: TransitionParams): Promise<SellerOrderResult> {
  const filter: Record<string, unknown> = { _id: params.sellerOrderId };
  if (params.scope?.sellerId) filter.seller = params.scope.sellerId;
  if (params.scope?.userId) filter.user = params.scope.userId;

  const sellerOrder = await SellerOrder.findOne(filter).session(session);
  if (!sellerOrder) throw AppError.notFound("Order not found");

  assertActorMayTransition(params.actor, sellerOrder.status, params.to);

  const change = {
    status: params.to,
    at: new Date(),
    actor: params.actor,
    ...(params.actorUserId ? { by: new Types.ObjectId(params.actorUserId) } : {}),
    ...(params.note ? { note: params.note } : {}),
  };

  // Conditional on the status we just read, so two people acting at once cannot both succeed.
  const updated = await SellerOrder.updateOne(
    { _id: sellerOrder._id, status: sellerOrder.status },
    {
      $set: {
        status: params.to,
        ...(params.to === "CANCELLED" && params.note ? { cancellationReason: params.note } : {}),
      },
      $push: { statusHistory: change },
    },
    { session },
  );
  if (updated.matchedCount === 0) {
    throw new AppError(409, "ORDER_CHANGED", "This order was changed by someone else. Refresh and try again.");
  }

  if (releasesStock(params.to)) await restock(session, sellerOrder._id);
  await updateCommission(session, sellerOrder._id, params.to);
  await refreshOrderStatus(session, sellerOrder.order);

  return { id: sellerOrder.id, orderNumber: sellerOrder.orderNumber, status: params.to };
}

/** The seller, customer and admin endpoints all call this. */
export async function transitionSellerOrder(params: TransitionParams): Promise<SellerOrderResult> {
  return runInTransaction((session) => applyTransition(session, params));
}

/* -------------------------------------------------------------------------- */
/*  Cleaning up                                                                */
/* -------------------------------------------------------------------------- */

/**
 * Frees stock held by checkouts that never completed (for example, the server stopped between
 * reserving and charging). Such a payment is still PROCESSING after `olderThanMinutes`.
 * Run with `npm run orders:release`. A scheduler for it comes with the deployment phase.
 */
export async function releaseStaleReservations(olderThanMinutes = 30): Promise<number> {
  const cutoff = new Date(Date.now() - olderThanMinutes * 60_000);
  const stale = await Payment.find({ status: "PROCESSING", createdAt: { $lt: cutoff } }).select("_id");

  let released = 0;
  for (const { id } of stale) {
    const done = await runInTransaction(async (session) => {
      const payment = await Payment.findOne({ _id: id, status: "PROCESSING" }).session(session);
      if (!payment) return false; // settled in the meantime

      payment.status = "FAILED";
      payment.failureReason = "The payment was not completed in time.";
      await payment.save({ session });

      const order = await Order.findOne({ payment: payment._id }).session(session);
      if (order) {
        const pending = await SellerOrder.find({ order: order._id, status: "PENDING" }).session(session);
        for (const sellerOrder of pending) {
          await applyTransition(session, {
            sellerOrderId: sellerOrder.id,
            to: "FAILED",
            actor: "SYSTEM",
            note: "The payment was not completed in time.",
          });
        }
      }
      return true;
    });
    if (done) released += 1;
  }
  return released;
}