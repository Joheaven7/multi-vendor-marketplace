import { Types } from "mongoose";
import { describe, expect, it } from "vitest";
import { Address } from "../models/Address";
import { Cart } from "../models/Cart";
import { Commission } from "../models/Commission";
import { Order } from "../models/Order";
import { OrderItem } from "../models/OrderItem";
import { Payment } from "../models/Payment";
import { Product } from "../models/Product";
import { ProductVariant } from "../models/ProductVariant";
import { SellerOrder } from "../models/SellerOrder";
import { Settings } from "../models/Settings";
import {
  placeOrder,
  releaseStaleReservations,
  transitionSellerOrder,
} from "../services/orders/order.service";
import { ensureOrderCounter } from "../services/orders/order-number";
import { setPaymentProvider, type ChargeResult, type PaymentProvider } from "../services/payments";
import { getSettings } from "../services/settings.service";
import { createUser, loginAs } from "./helpers";
import { addProduct, makeCategory } from "./public-fixtures";
import { createSellerUser } from "./helpers";
import {
  addToCart,
  addressFor,
  payBody,
  payNow,
  readyToPay,
  validAddress,
  type Ready,
} from "./shop-fixtures";

class ThrowingProvider implements PaymentProvider {
  readonly name = "throwing";
  async charge(): Promise<ChargeResult> {
    throw new Error("the provider is down");
  }
}

const sellerOrdersOf = () => SellerOrder.find().sort({ orderNumber: 1 });
const stockOf = async (variantId: string) => (await ProductVariant.findById(variantId))?.stock;

/** A paid order: seller orders CONFIRMED. */
async function confirmedOrder() {
  const c = await readyToPay();
  await payNow(c.agent, payBody(c)).expect(201);
  const [a, b] = await sellerOrdersOf();
  return { c, a, b };
}

/** A cash-on-delivery order: seller orders PENDING. */
async function cashOrder() {
  const c = await readyToPay();
  await payNow(c.agent, payBody(c, { method: "CASH_ON_DELIVERY" })).expect(201);
  const [a, b] = await sellerOrdersOf();
  return { c, a, b };
}

const bySeller = (so: { id: string; seller: Types.ObjectId }, to: "CONFIRMED" | "PROCESSING" | "SHIPPED" | "DELIVERED" | "CANCELLED", userId: string) =>
  transitionSellerOrder({
    sellerOrderId: so.id,
    to,
    actor: "SELLER",
    actorUserId: userId,
    scope: { sellerId: so.seller.toString() },
  });

const byCustomer = (so: { id: string }, c: Ready, note?: string) =>
  transitionSellerOrder({
    sellerOrderId: so.id,
    to: "CANCELLED",
    actor: "CUSTOMER",
    actorUserId: c.customer.id,
    scope: { userId: c.customer.id },
    note,
  });

describe("placing an order", () => {
  it("creates one parent order and one seller order per seller", async () => {
    const c = await readyToPay();
    const res = await payNow(c.agent, payBody(c)).expect(201);

    const summary = res.body.data.order;
    expect(summary).toMatchObject({ orderNumber: "1001", status: "CONFIRMED", total: 2600 });
    expect(summary.sellerOrders.map((so: { orderNumber: string }) => so.orderNumber)).toEqual(["1001-A", "1001-B"]);
    expect(summary.sellerOrders.map((so: { storeName: string }) => so.storeName)).toEqual([
      c.a.seller.storeName,
      c.b.seller.storeName,
    ]);

    const order = await Order.findOne();
    expect(order).toMatchObject({
      orderNumber: "1001",
      subtotal: 2300,
      deliveryTotal: 300,
      total: 2600,
      status: "CONFIRMED",
      currency: "ETB",
    });
    expect(order?.user.toString()).toBe(c.customer.id);

    const payment = await Payment.findOne();
    expect(order?.payment.toString()).toBe(payment?.id);
    expect(payment?.order?.toString()).toBe(order?.id);

    const [a, b] = await sellerOrdersOf();
    expect(a).toMatchObject({ orderNumber: "1001-A", subtotal: 1800, deliveryFee: 150, total: 1950, status: "CONFIRMED" });
    expect(a.seller.toString()).toBe(c.a.seller.id);
    expect(b).toMatchObject({ orderNumber: "1001-B", subtotal: 500, deliveryFee: 150, total: 650, status: "CONFIRMED" });
    expect(b.seller.toString()).toBe(c.b.seller.id);
    expect(a.total + b.total).toBe(order?.total);

    expect(a.statusHistory.map((h) => [h.status, h.actor])).toEqual([
      ["PENDING", "SYSTEM"],
      ["CONFIRMED", "SYSTEM"],
    ]);
  });

  it("copies what was bought, so later changes do not rewrite the order", async () => {
    const c = await readyToPay();
    await payNow(c.agent, payBody(c)).expect(201);

    const [a] = await sellerOrdersOf();
    const items = await OrderItem.find({ sellerOrder: a._id });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      productName: "Leather Shoe",
      unitPrice: 1000,
      discountPercent: 10,
      unitFinalPrice: 900,
      quantity: 2,
      lineTotal: 1800,
      optionSummary: "",
    });
    expect(items[0].sku).toMatch(/^SKU-/);

    // The seller renames and reprices the product, and the customer edits the address.
    await Product.updateOne({ _id: c.shoe._id }, { name: "Renamed Shoe", discountPercent: 50 });
    await ProductVariant.updateOne({ _id: c.shoeVariant._id }, { price: 5000 });
    await Address.updateOne({ _id: c.addressId }, { city: "Moved Town" });

    const after = await OrderItem.findOne({ sellerOrder: a._id });
    expect(after).toMatchObject({ productName: "Leather Shoe", unitPrice: 1000, unitFinalPrice: 900 });

    const order = await Order.findOne();
    expect(order?.shippingAddress).toMatchObject({
      fullName: validAddress.fullName,
      phone: validAddress.phone,
      region: validAddress.region,
      city: "Jimma",
    });
  });

  it("takes exactly the stock that was bought", async () => {
    const c = await readyToPay();
    await payNow(c.agent, payBody(c)).expect(201);

    expect(await stockOf(c.shoeVariant.id)).toBe(8);
    expect(await stockOf(c.shirtVariant.id)).toBe(3);

    expect(await Product.findById(c.shoe.id)).toMatchObject({ totalStock: 8, soldCount: 2 });
    expect(await Product.findById(c.shirt.id)).toMatchObject({ totalStock: 3, soldCount: 1 });
  });

  it("records a commission for each seller order", async () => {
    const c = await readyToPay();
    await payNow(c.agent, payBody(c)).expect(201);

    const commissions = await Commission.find().sort({ orderAmount: -1 });
    expect(commissions.map((x) => [x.orderAmount, x.ratePercent, x.commissionAmount, x.sellerEarnings, x.deliveryFee, x.status])).toEqual([
      [1800, 10, 180, 1620, 150, "PENDING"],
      [500, 10, 50, 450, 150, "PENDING"],
    ]);

    const [a] = await sellerOrdersOf();
    expect(a).toMatchObject({ commissionRatePercent: 10, commissionAmount: 180, sellerEarnings: 1620 });
  });

  it("keeps the commission rate that applied at the time of the order", async () => {
    const c = await readyToPay();
    await payNow(c.agent, payBody(c)).expect(201);

    await Settings.updateOne({ key: "marketplace" }, { commissionRatePercent: 20 });

    await addToCart(c.agent, c.shoeVariant.id, 1);
    const second = await payNow(c.agent, payBody(c, { expectedTotal: 1050 })).expect(201); // 900 + 150
    expect(second.body.data.order.orderNumber).toBe("1002");

    const orders = await SellerOrder.find().sort({ orderNumber: 1 });
    expect(orders.map((so) => [so.orderNumber, so.commissionRatePercent, so.commissionAmount])).toEqual([
      ["1001-A", 10, 180],
      ["1001-B", 10, 50],
      ["1002-A", 20, 180],
    ]);
  });

  it("puts several items from one seller into one seller order", async () => {
    const c = await readyToPay();
    const belt = await addProduct(c.a.seller._id, c.shoeCategory._id, { name: "Leather Belt", price: 400, stock: 5 });
    const beltVariant = (await ProductVariant.findOne({ product: belt._id }))!;
    await addToCart(c.agent, beltVariant.id, 1);

    // Seller A: 1,800 + 400 + 150 delivery. Seller B: 500 + 150 delivery.
    const res = await payNow(c.agent, payBody(c, { expectedTotal: 3000 })).expect(201);
    expect(res.body.data.order.sellerOrders).toHaveLength(2);

    const [a, b] = await sellerOrdersOf();
    expect(await OrderItem.countDocuments({ sellerOrder: a._id })).toBe(2);
    expect(await OrderItem.countDocuments({ sellerOrder: b._id })).toBe(1);
    expect(a.subtotal).toBe(2200);
  });

  it("numbers orders one after another", async () => {
    const first = await readyToPay();
    const second = await readyToPay();

    const one = await payNow(first.agent, payBody(first)).expect(201);
    const two = await payNow(second.agent, payBody(second)).expect(201);

    expect(one.body.data.order.orderNumber).toBe("1001");
    expect(two.body.data.order.orderNumber).toBe("1002");
    expect(two.body.data.order.sellerOrders[0].orderNumber).toBe("1002-A");
  });

  it("keeps the order and the stock held for cash on delivery and for a pending payment", async () => {
    const c = await cashOrder();

    expect(c.a.status).toBe("PENDING");
    expect(c.b.status).toBe("PENDING");
    expect(c.a.statusHistory).toHaveLength(1);
    expect(await Order.findOne()).toMatchObject({ status: "PENDING" });
    expect(await Payment.findOne()).toMatchObject({ status: "PENDING", method: "CASH_ON_DELIVERY" });
    expect(await stockOf(c.c.shoeVariant.id)).toBe(8);
    expect((await Cart.findOne({ user: c.c.customer._id }))?.items).toHaveLength(0);
    expect((await Commission.find()).every((x) => x.status === "PENDING")).toBe(true);
  });
});

describe("a failed payment", () => {
  it("fails the order, gives the stock back and keeps the cart", async () => {
    const c = await readyToPay();
    const res = await payNow(c.agent, payBody(c, { simulate: "failed" })).expect(201);

    expect(res.body.data.payment.status).toBe("FAILED");
    expect(res.body.data.order).toBeNull();

    expect(await Order.findOne()).toMatchObject({ orderNumber: "1001", status: "FAILED" });
    const [a, b] = await sellerOrdersOf();
    expect([a.status, b.status]).toEqual(["FAILED", "FAILED"]);
    expect(a.statusHistory.map((h) => h.status)).toEqual(["PENDING", "FAILED"]);

    expect(await stockOf(c.shoeVariant.id)).toBe(10);
    expect(await stockOf(c.shirtVariant.id)).toBe(4);
    expect(await Product.findById(c.shoe.id)).toMatchObject({ totalStock: 10, soldCount: 0 });
    expect((await Commission.find()).every((x) => x.status === "CANCELLED")).toBe(true);
    expect((await Cart.findOne({ user: c.customer._id }))?.items).toHaveLength(2);
  });

  it("also fails the order when the provider is down, and the next attempt gets a new number", async () => {
    const c = await readyToPay();
    setPaymentProvider(new ThrowingProvider());

    const down = await payNow(c.agent, payBody(c)).expect(201);
    expect(down.body.data.payment.status).toBe("FAILED");
    expect(await stockOf(c.shoeVariant.id)).toBe(10);

    setPaymentProvider(undefined);
    const retry = await payNow(c.agent, payBody(c)).expect(201);
    expect(retry.body.data.order.orderNumber).toBe("1002");
    expect(await stockOf(c.shoeVariant.id)).toBe(8);
  });
});

describe("overselling", () => {
  it("lets only one of two simultaneous buyers have the last unit", async () => {
    const category = await makeCategory("Rare Things");
    const seller = await createSellerUser("ACTIVE");
    const product = await addProduct(seller.seller._id, category._id, { name: "Last Piece", price: 1000, stock: 1 });
    const variant = (await ProductVariant.findOne({ product: product._id }))!;

    const buyer = async () => {
      const user = await createUser();
      const agent = await loginAs(user.email);
      await addToCart(agent, variant.id, 1);
      const address = await addressFor(agent);
      return { user, agent, body: { addressId: address.id, method: "MOCK_CARD", expectedTotal: 1150 } };
    };
    const one = await buyer();
    const two = await buyer();

    const [first, second] = await Promise.all([
      payNow(one.agent, one.body),
      payNow(two.agent, two.body),
    ]);

    expect([first.status, second.status].sort()).toEqual([201, 409]);

    const loser = first.status === 409 ? first : second;
    expect(["STOCK_CHANGED", "CART_NOT_READY"]).toContain(loser.body.error.code);

    expect(await stockOf(variant.id)).toBe(0);
    expect(await Order.countDocuments()).toBe(1);
    expect(await Payment.countDocuments()).toBe(1);
    expect((await Cart.find()).map((cart) => cart.items.length).sort()).toEqual([0, 1]);
  });
});

describe("repeating a payment", () => {
  it("returns the same order and takes the stock only once", async () => {
    const c = await readyToPay();
    const key = "repeat-key-0001";

    const first = await payNow(c.agent, payBody(c), key).expect(201);
    const second = await payNow(c.agent, payBody(c), key).expect(200);

    expect(second.body.data.replayed).toBe(true);
    expect(second.body.data.order.id).toBe(first.body.data.order.id);
    expect(await Order.countDocuments()).toBe(1);
    expect(await stockOf(c.shoeVariant.id)).toBe(8);
  });
});

describe("moving a seller order forward", () => {
  it("follows the whole lifecycle, earns the commission on delivery and derives the parent status", async () => {
    const { c, a, b } = await cashOrder();

    for (const step of ["CONFIRMED", "PROCESSING", "SHIPPED", "DELIVERED"] as const) {
      const result = await bySeller(a, step, c.a.user.id);
      expect(result.status).toBe(step);
    }

    const delivered = await SellerOrder.findById(a.id);
    expect(delivered?.statusHistory.map((h) => h.status)).toEqual([
      "PENDING",
      "CONFIRMED",
      "PROCESSING",
      "SHIPPED",
      "DELIVERED",
    ]);
    expect(delivered?.statusHistory.at(-1)).toMatchObject({ actor: "SELLER" });
    expect(await Commission.findOne({ sellerOrder: a._id })).toMatchObject({ status: "EARNED" });
    expect((await Commission.findOne({ sellerOrder: a._id }))?.earnedAt).toBeInstanceOf(Date);

    // The other seller has not moved yet, so the order as a whole has not either.
    expect((await Order.findOne())?.status).toBe("PENDING");
    expect(await Commission.findOne({ sellerOrder: b._id })).toMatchObject({ status: "PENDING" });

    for (const step of ["CONFIRMED", "PROCESSING", "SHIPPED", "DELIVERED"] as const) {
      await bySeller(b, step, c.b.user.id);
    }
    expect((await Order.findOne())?.status).toBe("DELIVERED");
  });

  it("rejects impossible and forbidden changes", async () => {
    const { c, a } = await confirmedOrder();

    // A seller cannot cancel (only the customer or an admin can).
    await expect(bySeller(a, "CANCELLED", c.a.user.id)).rejects.toMatchObject({ code: "TRANSITION_NOT_ALLOWED" });
    // Skipping a step is not possible.
    await expect(bySeller(a, "SHIPPED", c.a.user.id)).rejects.toMatchObject({ code: "INVALID_TRANSITION" });

    for (const step of ["PROCESSING", "SHIPPED", "DELIVERED"] as const) await bySeller(a, step, c.a.user.id);
    // Going backwards is not possible, whoever asks.
    await expect(bySeller(a, "PROCESSING", c.a.user.id)).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
    await expect(
      transitionSellerOrder({ sellerOrderId: a.id, to: "PROCESSING", actor: "ADMIN" }),
    ).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
  });

  it("only lets a seller or customer touch their own orders", async () => {
    const { c, a, b } = await confirmedOrder();
    const stranger = await createUser();

    // Seller B pretends A's order is theirs.
    await expect(
      transitionSellerOrder({
        sellerOrderId: a.id,
        to: "PROCESSING",
        actor: "SELLER",
        scope: { sellerId: b.seller.toString() },
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    // Another customer tries to cancel it.
    await expect(
      transitionSellerOrder({
        sellerOrderId: a.id,
        to: "CANCELLED",
        actor: "CUSTOMER",
        scope: { userId: stranger.id },
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    expect((await SellerOrder.findById(a.id))?.status).toBe("CONFIRMED");
    expect(c.customer.id).not.toBe(stranger.id);
  });
});

describe("cancelling", () => {
  it("lets the customer cancel one seller order, gives its stock back and cancels its commission", async () => {
    const { c, a, b } = await confirmedOrder();

    const result = await byCustomer(a, c, "Changed my mind");
    expect(result.status).toBe("CANCELLED");

    const cancelled = await SellerOrder.findById(a.id);
    expect(cancelled?.cancellationReason).toBe("Changed my mind");
    expect(cancelled?.statusHistory.map((h) => h.status)).toEqual(["PENDING", "CONFIRMED", "CANCELLED"]);
    expect(cancelled?.statusHistory.at(-1)).toMatchObject({ actor: "CUSTOMER", note: "Changed my mind" });
    expect(cancelled?.statusHistory.at(-1)?.by?.toString()).toBe(c.customer.id);

    expect(await stockOf(c.shoeVariant.id)).toBe(10); // back to the original
    expect(await stockOf(c.shirtVariant.id)).toBe(3); // the other seller's order is untouched
    expect(await Product.findById(c.shoe.id)).toMatchObject({ totalStock: 10, soldCount: 0 });
    expect(await Commission.findOne({ sellerOrder: a._id })).toMatchObject({ status: "CANCELLED" });
    expect(await Commission.findOne({ sellerOrder: b._id })).toMatchObject({ status: "PENDING" });

    // The parent follows the seller order that is still active.
    expect((await Order.findOne())?.status).toBe("CONFIRMED");
    // The payment itself is not changed here (refunds are a later feature).
    expect((await Payment.findOne())?.status).toBe("SUCCESSFUL");

    await byCustomer(b, c);
    expect((await Order.findOne())?.status).toBe("CANCELLED");
    expect(await stockOf(c.shirtVariant.id)).toBe(4);
  });

  it("is not possible once the seller has started preparing the order", async () => {
    const { c, a } = await confirmedOrder();
    await bySeller(a, "PROCESSING", c.a.user.id);

    await expect(byCustomer(a, c)).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
    expect(await stockOf(c.shoeVariant.id)).toBe(8);
  });

  it("lets only one of two simultaneous, conflicting changes win", async () => {
    const { c, a } = await confirmedOrder();

    const results = await Promise.allSettled([
      byCustomer(a, c, "Too slow"),
      bySeller(a, "PROCESSING", c.a.user.id),
    ]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);

    const final = await SellerOrder.findById(a.id);
    if (final?.status === "CANCELLED") {
      expect(await stockOf(c.shoeVariant.id)).toBe(10);
    } else {
      expect(final?.status).toBe("PROCESSING");
      expect(await stockOf(c.shoeVariant.id)).toBe(8);
    }
  });
});

describe("releasing stale reservations", () => {
  async function reservation() {
    const c = await readyToPay();
    await ensureOrderCounter();
    const settings = await getSettings();

    const placed = await placeOrder({
      customer: { id: c.customer.id, name: c.customer.name, email: c.customer.email },
      addressId: c.addressId,
      method: "MOCK_CARD",
      expectedTotal: c.total,
      idempotencyKey: "stale-key-0001",
      requestFingerprint: "fingerprint",
      settings,
    });
    return { c, placed };
  }

  it("frees the stock of a checkout that never completed", async () => {
    const { c, placed } = await reservation();

    expect(await stockOf(c.shoeVariant.id)).toBe(8); // held
    expect(await releaseStaleReservations(30)).toBe(0); // too recent

    await Payment.collection.updateOne(
      { _id: new Types.ObjectId(placed.paymentId) },
      { $set: { createdAt: new Date(Date.now() - 60 * 60 * 1000) } },
    );
    expect(await releaseStaleReservations(30)).toBe(1);

    expect(await Payment.findById(placed.paymentId)).toMatchObject({ status: "FAILED" });
    expect(await Order.findById(placed.orderId)).toMatchObject({ status: "FAILED" });
    expect(await stockOf(c.shoeVariant.id)).toBe(10);
    expect(await stockOf(c.shirtVariant.id)).toBe(4);
    expect((await Commission.find()).every((x) => x.status === "CANCELLED")).toBe(true);
    expect(await releaseStaleReservations(30)).toBe(0); // nothing left to do
  });

  it("never touches a payment that has been settled", async () => {
    const c = await readyToPay();
    await payNow(c.agent, payBody(c, { method: "CASH_ON_DELIVERY" })).expect(201);

    expect(await releaseStaleReservations(0)).toBe(0);
    expect(await stockOf(c.shoeVariant.id)).toBe(8);
    expect((await Order.findOne())?.status).toBe("PENDING");
  });
});