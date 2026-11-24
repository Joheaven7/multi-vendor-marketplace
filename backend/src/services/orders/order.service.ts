import { Types, type ClientSession, type HydratedDocument } from "mongoose";
import { LOW_STOCK_THRESHOLD } from "../../constants/stock";
import { Address } from "../../models/Address";
import { Cart } from "../../models/Cart";
import { Commission } from "../../models/Commission";
import { Order } from "../../models/Order";
import { OrderItem, type IOrderItem } from "../../models/OrderItem";
import type { OrderActor, OrderStatus } from "../../models/order-types";
import { Payment, type PaymentMethod } from "../../models/Payment";
import { Product } from "../../models/Product";
import { ProductVariant } from "../../models/ProductVariant";
import { Seller } from "../../models/Seller";
import { SellerOrder, type ISellerOrder } from "../../models/SellerOrder";
import { AppError } from "../../utils/AppError";
import { runInTransaction } from "../../utils/transaction";
import { buildCartDTO, loadCartEntries } from "../cart.service";
import { calculateCommission } from "../commission.service";
import { notify } from "../notification.service";
import { claimPayment, recordPaymentResult } from "../payment.service";
import type { ChargeResult } from "../payments";
import { refreshProductStats } from "../product.service";
import type { MarketplaceSettings } from "../settings.service";
import { allocateOrderNumber, sellerOrderNumber } from "./order-number";
import { assertActorMayTransition, deriveOrderStatus, releasesStock } from "./order-state-machine";

const etb = (amount: number) => `${amount.toLocaleString("en-US")} ETB`;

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
 * Tells the customer their order was placed, each seller they have a new order, and a seller when
 * an item of theirs just ran low. Runs in the same transaction as the order's confirmation.
 */
async function announceOrder(
  session: ClientSession,
  orderId: string,
  paymentStatus: ChargeResult["status"],
  sellerOrders: HydratedDocument<ISellerOrder>[],
  items: HydratedDocument<IOrderItem>[],
) {
  const order = await Order.findById(orderId).select("orderNumber user").session(session);
  if (!order) return;

  const sellers = await Seller.find({ _id: { $in: sellerOrders.map((so) => so.seller) } })
    .select("user storeName")
    .session(session);
  const sellerById = new Map(sellers.map((seller) => [seller.id, seller]));

  await notify(
    {
      user: order.user,
      type: "ORDER_PLACED",
      title: `Order #${order.orderNumber} placed`,
      message:
        paymentStatus === "SUCCESSFUL"
          ? "Thank you! Your payment was received and the sellers have been told."
          : "Your order was placed. The sellers have been told.",
      link: `/dashboard/orders/${order.id}`,
      dedupeKey: `order-placed:${order.id}`,
    },
    session,
  );

  for (const sellerOrder of sellerOrders) {
    const seller = sellerById.get(sellerOrder.seller.toString());
    if (!seller) continue;

    await notify(
      {
        user: seller.user,
        type: "NEW_ORDER",
        title: `New order ${sellerOrder.orderNumber}`,
        message: `${etb(sellerOrder.total)} to deliver. Open it to confirm and prepare it.`,
        link: `/seller/orders/${sellerOrder.id}`,
        dedupeKey: `new-order:${sellerOrder.id}`,
      },
      session,
    );
  }

  // Low stock: only when this order took a variant below its product's own threshold.
  const variants = await ProductVariant.find({ _id: { $in: items.map((item) => item.variant) } })
    .select("stock")
    .session(session);
  const stockByVariant = new Map(variants.map((variant) => [variant.id, variant.stock]));
  const products = await Product.find({ _id: { $in: [...new Set(items.map((item) => item.product.toString()))] } })
    .select("lowStockThreshold")
    .session(session);
  const thresholdByProduct = new Map(products.map((product) => [product.id, product.lowStockThreshold ?? LOW_STOCK_THRESHOLD]));

  // At most one alert per variant per day, however many orders touch it.
  const today = new Date().toISOString().slice(0, 10);
  for (const item of items) {
    const stock = stockByVariant.get(item.variant.toString());
    const threshold = thresholdByProduct.get(item.product.toString()) ?? LOW_STOCK_THRESHOLD;
    const crossed = stock !== undefined && stock <= threshold && stock + item.quantity > threshold;
    const seller = sellerById.get(item.seller.toString());
    if (!crossed || !seller) continue;

    await notify(
      {
        user: seller.user,
        type: "LOW_STOCK",
        title: "Running low",
        message: `${item.productName}${item.optionSummary ? ` (${item.optionSummary})` : ""}: ${
          stock === 0 ? "out of stock" : `only ${stock} left`
        }.`,
        link: "/seller/inventory",
        dedupeKey: `low-stock:${item.variant}:${today}`,
      },
      session,
    );
  }
}

/**
 * Stores the payment result and moves the order with it, in one transaction:
 *   SUCCESSFUL -> seller orders CONFIRMED, cart emptied, everyone told
 *   PENDING    -> seller orders stay PENDING (cash on delivery), cart emptied, everyone told
 *   FAILED     -> seller orders FAILED, stock given back, cart kept, nobody told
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
      const items = await OrderItem.find({ order: params.orderId }).session(session);
      await Cart.updateOne(
        { user: params.userId },
        { $pull: { items: { variant: { $in: items.map((item) => item.variant) } } } } as never,
        { session },
      );

      await announceOrder(session, params.orderId, params.result.status, sellerOrders, items);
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

type OrderRef = { id: string; orderNumber: string; order: Types.ObjectId; user: Types.ObjectId; seller: Types.ObjectId };

/**
 * Tells the right people about a status change, in the same transaction as the change itself.
 * Each status happens at most once per seller order, so the key "type:seller order" is unique.
 */
async function notifyTransition(session: ClientSession, sellerOrder: OrderRef, params: TransitionParams) {
  const { to, actor, note } = params;

  const seller = await Seller.findById(sellerOrder.seller).select("user storeName").session(session);
  const store = seller?.storeName ?? "The seller";
  const customerLink = `/dashboard/orders/${sellerOrder.order}`;
  const key = (type: string) => `${type}:${sellerOrder.id}`;

  if (to === "CONFIRMED" && actor !== "SYSTEM") {
    // A paid order is confirmed by the system together with "order placed": nothing more to say.
    await notify(
      {
        user: sellerOrder.user,
        type: "ORDER_CONFIRMED",
        title: `Order ${sellerOrder.orderNumber} confirmed`,
        message: `${store} confirmed your order and will prepare it.`,
        link: customerLink,
        dedupeKey: key("order-confirmed"),
      },
      session,
    );
  }

  if (to === "SHIPPED") {
    await notify(
      {
        user: sellerOrder.user,
        type: "ORDER_SHIPPED",
        title: `Order ${sellerOrder.orderNumber} has shipped`,
        message: `${store} sent it your way.${note ? ` “${note}”` : ""}`,
        link: customerLink,
        dedupeKey: key("order-shipped"),
      },
      session,
    );
  }

  if (to === "DELIVERED") {
    await notify(
      {
        user: sellerOrder.user,
        type: "ORDER_DELIVERED",
        title: `Order ${sellerOrder.orderNumber} was delivered`,
        message: "Enjoying it? Write a review of your items.",
        link: customerLink,
        dedupeKey: key("order-delivered"),
      },
      session,
    );
  }

  if (to === "CANCELLED") {
    const reason = note ? ` Reason: ${note}` : "";

    if (actor === "ADMIN") {
      await notify(
        {
          user: sellerOrder.user,
          type: "ORDER_CANCELLED",
          title: `Order ${sellerOrder.orderNumber} was cancelled`,
          message: `The marketplace team cancelled your items from ${store}.${reason}`,
          link: customerLink,
          dedupeKey: key("order-cancelled"),
        },
        session,
      );
    }

    // The seller always hears about a cancellation, whoever asked for it.
    if (seller && (actor === "CUSTOMER" || actor === "ADMIN")) {
      await notify(
        {
          user: seller.user,
          type: "SELLER_ORDER_CANCELLED",
          title: `Order ${sellerOrder.orderNumber} was cancelled`,
          message: `${actor === "CUSTOMER" ? "The customer" : "The marketplace team"} cancelled it.${reason}`,
          link: `/seller/orders/${sellerOrder.id}`,
          dedupeKey: key("seller-order-cancelled"),
        },
        session,
      );
    }
  }
}

/**
 * The single place where a seller order changes status: checks the state machine and who may
 * do it, records the history, gives stock back, settles the commission, updates the parent
 * and tells the people concerned.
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
  await notifyTransition(session, sellerOrder, params);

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