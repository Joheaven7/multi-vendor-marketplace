import request from "supertest";
import { describe, expect, it } from "vitest";
import { Order } from "../models/Order";
import { SellerOrder } from "../models/SellerOrder";
import { transitionSellerOrder } from "../services/orders/order.service";
import { app, createAdminAgent, createSellerUser, createUser, loginAs } from "./helpers";
import { addToCart, addressFor, payBody, payNow, readyToPay, type Ready } from "./shop-fixtures";

/** A paid order from two sellers (1001-A and 1001-B), and a signed-in client for each seller. */
async function paidOrder() {
  const c = await readyToPay();
  await payNow(c.agent, payBody(c)).expect(201);

  const [a, b] = await SellerOrder.find().sort({ orderNumber: 1 });
  const order = (await Order.findOne())!;
  const sellerA = await loginAs(c.a.user.email);
  const sellerB = await loginAs(c.b.user.email);
  return { c, a, b, order, sellerA, sellerB };
}

/** A second, smaller purchase by the same customer: 1 shoe (900) + 150 delivery. */
async function buyOneMoreShoe(c: Ready) {
  await addToCart(c.agent, c.shoeVariant.id, 1);
  await payNow(c.agent, payBody(c, { expectedTotal: 1050 })).expect(201);
}

const sellerMove = (
  c: Ready,
  so: { id: string; seller: { toString(): string } },
  to: "CONFIRMED" | "PROCESSING" | "SHIPPED" | "DELIVERED",
  note?: string,
) =>
  transitionSellerOrder({
    sellerOrderId: so.id,
    to,
    actor: "SELLER",
    actorUserId: c.a.user.id,
    scope: { sellerId: so.seller.toString() },
    note,
  });

type Row = { orderNumber: string };
const numbers = (rows: Row[]) => rows.map((row) => row.orderNumber);

describe("customer: access", () => {
  it("needs a signed-in customer or seller", async () => {
    await request(app).get("/api/orders").expect(401);
    await request(app).get("/api/orders/507f1f77bcf86cd799439011").expect(401);

    const admin = await createAdminAgent();
    await admin.get("/api/orders").expect(403);
  });
});

describe("customer: GET /api/orders", () => {
  it("lists their orders, newest first, with each seller's status", async () => {
    const { c } = await paidOrder();
    await buyOneMoreShoe(c);

    const res = await c.agent.get("/api/orders").expect(200);
    const items = res.body.data.items;

    expect(numbers(items)).toEqual(["1002", "1001"]);
    expect(items[1]).toMatchObject({ status: "CONFIRMED", total: 2600, itemCount: 3 });
    expect(items[1].sellerOrders.map((so: { orderNumber: string; status: string }) => [so.orderNumber, so.status])).toEqual([
      ["1001-A", "CONFIRMED"],
      ["1001-B", "CONFIRMED"],
    ]);
    expect(items[1].sellerOrders[0].storeName).toBe(c.a.seller.storeName);
    expect(items[0]).toMatchObject({ total: 1050, itemCount: 1 });
  });

  it("paginates", async () => {
    const { c } = await paidOrder();
    await buyOneMoreShoe(c);

    const res = await c.agent.get("/api/orders?limit=1&page=2").expect(200);
    expect(numbers(res.body.data.items)).toEqual(["1001"]);
    expect(res.body.data.pagination).toMatchObject({ page: 2, limit: 1, total: 2, totalPages: 2 });

    await c.agent.get("/api/orders?limit=500").expect(400);
  });

  it("never shows someone else's orders", async () => {
    await paidOrder();
    const stranger = await loginAs((await createUser()).email);

    const res = await stranger.get("/api/orders").expect(200);
    expect(res.body.data.items).toEqual([]);
  });

  it("does not show a failed payment as an order", async () => {
    const c = await readyToPay();
    await payNow(c.agent, payBody(c, { simulate: "failed" })).expect(201);

    const failed = (await Order.findOne())!;
    expect(failed.status).toBe("FAILED"); // it exists internally...

    const list = await c.agent.get("/api/orders").expect(200);
    expect(list.body.data.items).toEqual([]); // ...but is never shown
    await c.agent.get(`/api/orders/${failed.id}`).expect(404);
  });

  it("shows a seller what they bought, but not as a sale", async () => {
    const c = await readyToPay();
    const sellerA = await loginAs(c.a.user.email);
    await addToCart(sellerA, c.shirtVariant.id, 1); // seller A buys seller B's shirt
    const address = await addressFor(sellerA);
    await payNow(sellerA, { addressId: address.id, method: "MOCK_CARD", expectedTotal: 650 }).expect(201);

    const purchases = await sellerA.get("/api/orders").expect(200);
    expect(purchases.body.data.items).toHaveLength(1);

    const sellerASales = await sellerA.get("/api/seller/orders").expect(200);
    expect(sellerASales.body.data.items).toEqual([]);

    const sellerBSales = await (await loginAs(c.b.user.email)).get("/api/seller/orders").expect(200);
    expect(numbers(sellerBSales.body.data.items)).toEqual(["1001-A"]);
  });
});

describe("customer: GET /api/orders/:id", () => {
  it("shows every seller's part with items, totals and timeline", async () => {
    const { c, order } = await paidOrder();

    const res = await c.agent.get(`/api/orders/${order.id}`).expect(200);
    const body = res.body.data.order;

    expect(body).toMatchObject({
      orderNumber: "1001",
      status: "CONFIRMED",
      subtotal: 2300,
      deliveryTotal: 300,
      total: 2600,
      payment: { status: "SUCCESSFUL", method: "MOCK_CARD" },
      shippingAddress: { fullName: "Hanna Bekele", phone: "0911223344", region: "Oromia", city: "Jimma" },
    });
    expect(body.payment.reference).toMatch(/^PAY-/);
    expect(body.sellerOrders).toHaveLength(2);

    const first = body.sellerOrders[0];
    expect(first).toMatchObject({
      orderNumber: "1001-A",
      status: "CONFIRMED",
      subtotal: 1800,
      deliveryFee: 150,
      total: 1950,
      canCancel: true,
      store: { name: c.a.seller.storeName, slug: c.a.seller.slug },
    });
    expect(first.items).toHaveLength(1);
    expect(first.items[0]).toMatchObject({
      productName: "Leather Shoe",
      quantity: 2,
      unitFinalPrice: 900,
      lineTotal: 1800,
    });
    expect(first.items[0].sku).toBeUndefined(); // sellers see SKUs, customers do not
    expect(first.timeline.map((t: { status: string; actor: string }) => [t.status, t.actor])).toEqual([
      ["PENDING", "SYSTEM"],
      ["CONFIRMED", "SYSTEM"],
    ]);
  });

  it("follows the seller's progress, including their notes, and stops offering cancellation", async () => {
    const { c, a, order } = await paidOrder();
    await sellerMove(c, a, "PROCESSING");
    await sellerMove(c, a, "SHIPPED", "Handed to the courier. Call 0911000000.");

    const res = await c.agent.get(`/api/orders/${order.id}`).expect(200);
    const body = res.body.data.order;
    const first = body.sellerOrders[0];

    expect(first.status).toBe("SHIPPED");
    expect(first.canCancel).toBe(false);
    expect(first.timeline.at(-1)).toMatchObject({
      status: "SHIPPED",
      actor: "SELLER",
      note: "Handed to the courier. Call 0911000000.",
    });
    // The other seller has not moved, so the order as a whole has not either.
    expect(body.status).toBe("CONFIRMED");
    expect(body.sellerOrders[1].canCancel).toBe(true);
  });

  it("shows the reason when a part was cancelled", async () => {
    const { c, a, order } = await paidOrder();
    await transitionSellerOrder({
      sellerOrderId: a.id,
      to: "CANCELLED",
      actor: "CUSTOMER",
      actorUserId: c.customer.id,
      scope: { userId: c.customer.id },
      note: "Found it cheaper elsewhere",
    });

    const res = await c.agent.get(`/api/orders/${order.id}`).expect(200);
    const first = res.body.data.order.sellerOrders[0];
    expect(first).toMatchObject({ status: "CANCELLED", cancellationReason: "Found it cheaper elsewhere", canCancel: false });
  });

  it("is a 404 for anyone else, and for bad ids", async () => {
    const { c, order } = await paidOrder();
    const stranger = await loginAs((await createUser()).email);
    const seller = await loginAs(c.a.user.email); // a seller is not the buyer either

    await stranger.get(`/api/orders/${order.id}`).expect(404);
    await seller.get(`/api/orders/${order.id}`).expect(404);
    await c.agent.get("/api/orders/507f1f77bcf86cd799439011").expect(404);
    await c.agent.get("/api/orders/not-an-id").expect(400);
  });
});

describe("seller: access", () => {
  it("needs an active seller", async () => {
    await request(app).get("/api/seller/orders").expect(401);

    const customer = await loginAs((await createUser()).email);
    await customer.get("/api/seller/orders").expect(403);

    const pending = await createSellerUser("PENDING");
    await (await loginAs(pending.user.email)).get("/api/seller/orders").expect(403);

    const suspended = await createSellerUser("SUSPENDED");
    const res = await (await loginAs(suspended.user.email)).get("/api/seller/orders").expect(403);
    expect(res.body.error.code).toBe("SELLER_NOT_ACTIVE");
  });
});

describe("seller: GET /api/seller/orders", () => {
  it("shows each seller only their own part, with their own earnings", async () => {
    const { sellerA, sellerB } = await paidOrder();

    const a = await sellerA.get("/api/seller/orders").expect(200);
    const b = await sellerB.get("/api/seller/orders").expect(200);

    expect(numbers(a.body.data.items)).toEqual(["1001-A"]);
    expect(numbers(b.body.data.items)).toEqual(["1001-B"]);
    expect(a.body.data.items[0]).toMatchObject({
      status: "CONFIRMED",
      recipientName: "Hanna Bekele",
      city: "Jimma",
      itemCount: 2,
      total: 1950,
      youEarn: 1770, // 1,800 - 180 commission + 150 delivery
      nextActions: ["PROCESSING"],
    });
    expect(b.body.data.items[0]).toMatchObject({ itemCount: 1, total: 650, youEarn: 600 });
  });

  it("counts orders per status for the tabs", async () => {
    const { sellerA } = await paidOrder();

    const res = await sellerA.get("/api/seller/orders").expect(200);
    expect(res.body.data.counts).toEqual({
      ALL: 1,
      PENDING: 0,
      CONFIRMED: 1,
      PROCESSING: 0,
      SHIPPED: 0,
      DELIVERED: 0,
      CANCELLED: 0,
    });
  });

  it("filters, searches, sorts and paginates", async () => {
    const { c, sellerA } = await paidOrder();
    await buyOneMoreShoe(c);

    const all = await sellerA.get("/api/seller/orders").expect(200);
    expect(numbers(all.body.data.items)).toEqual(["1002-A", "1001-A"]); // newest first

    const waiting = await sellerA.get("/api/seller/orders?status=CONFIRMED").expect(200);
    expect(numbers(waiting.body.data.items)).toEqual(["1001-A", "1002-A"]); // longest waiting first

    const none = await sellerA.get("/api/seller/orders?status=SHIPPED").expect(200);
    expect(none.body.data.items).toEqual([]);
    expect(none.body.data.counts).toMatchObject({ ALL: 2, CONFIRMED: 2, SHIPPED: 0 }); // tabs ignore the filter

    expect(numbers((await sellerA.get("/api/seller/orders?search=1002").expect(200)).body.data.items)).toEqual(["1002-A"]);
    expect((await sellerA.get("/api/seller/orders?search=nothing").expect(200)).body.data.items).toEqual([]);

    const page2 = await sellerA.get("/api/seller/orders?limit=1&page=2").expect(200);
    expect(page2.body.data.pagination).toMatchObject({ page: 2, total: 2, totalPages: 2 });

    await sellerA.get("/api/seller/orders?status=FAILED").expect(400);
    await sellerA.get("/api/seller/orders?status=NOPE").expect(400);
  });

  it("does not show a failed payment as an order", async () => {
    const c = await readyToPay();
    await payNow(c.agent, payBody(c, { simulate: "failed" })).expect(201);

    const res = await (await loginAs(c.a.user.email)).get("/api/seller/orders").expect(200);
    expect(res.body.data.items).toEqual([]);
    expect(res.body.data.counts.ALL).toBe(0);
  });
});

describe("seller: GET /api/seller/orders/:id", () => {
  it("shows the items, who to deliver to, the earnings and the valid next steps", async () => {
    const { a, sellerA } = await paidOrder();

    const res = await sellerA.get(`/api/seller/orders/${a.id}`).expect(200);
    const body = res.body.data.order;

    expect(body).toMatchObject({
      orderNumber: "1001-A",
      status: "CONFIRMED",
      recipient: { fullName: "Hanna Bekele", phone: "0911223344", region: "Oromia", city: "Jimma" },
      payment: { method: "MOCK_CARD", cashToCollect: 0 },
      amounts: {
        subtotal: 1800,
        deliveryFee: 150,
        total: 1950,
        commissionRatePercent: 10,
        commissionAmount: 180,
        commissionStatus: "PENDING",
        youEarn: 1770,
      },
      nextActions: ["PROCESSING"],
    });
    expect(body.items).toHaveLength(1);
    expect(body.items[0]).toMatchObject({ productName: "Leather Shoe", quantity: 2, unitFinalPrice: 900, lineTotal: 1800 });
    expect(body.items[0].sku).toMatch(/^SKU-/);
    expect(body.timeline.map((t: { status: string }) => t.status)).toEqual(["PENDING", "CONFIRMED"]);
  });

  it("tells the seller how much cash to collect for cash on delivery, and that they must confirm first", async () => {
    const c = await readyToPay();
    await payNow(c.agent, payBody(c, { method: "CASH_ON_DELIVERY" })).expect(201);
    const [a, b] = await SellerOrder.find().sort({ orderNumber: 1 });

    const asA = await (await loginAs(c.a.user.email)).get(`/api/seller/orders/${a.id}`).expect(200);
    expect(asA.body.data.order).toMatchObject({
      status: "PENDING",
      payment: { method: "CASH_ON_DELIVERY", cashToCollect: 1950 },
      nextActions: ["CONFIRMED"],
    });

    const asB = await (await loginAs(c.b.user.email)).get(`/api/seller/orders/${b.id}`).expect(200);
    expect(asB.body.data.order.payment.cashToCollect).toBe(650); // each seller collects only their own part
  });

  it("shows earned commission after delivery, and no earnings or cash after a cancellation", async () => {
    const { c, a, b, sellerA, sellerB } = await paidOrder();

    for (const step of ["PROCESSING", "SHIPPED", "DELIVERED"] as const) await sellerMove(c, a, step);
    const delivered = (await sellerA.get(`/api/seller/orders/${a.id}`).expect(200)).body.data.order;
    expect(delivered).toMatchObject({ status: "DELIVERED", nextActions: [] });
    expect(delivered.amounts).toMatchObject({ commissionStatus: "EARNED", youEarn: 1770 });

    await transitionSellerOrder({
      sellerOrderId: b.id,
      to: "CANCELLED",
      actor: "CUSTOMER",
      scope: { userId: c.customer.id },
    });
    const cancelled = (await sellerB.get(`/api/seller/orders/${b.id}`).expect(200)).body.data.order;
    expect(cancelled).toMatchObject({ status: "CANCELLED", nextActions: [] });
    expect(cancelled.amounts).toMatchObject({ commissionStatus: "CANCELLED", youEarn: 0 });
  });

  it("is a 404 for another seller's order, and for bad ids", async () => {
    const { a, sellerB } = await paidOrder();

    await sellerB.get(`/api/seller/orders/${a.id}`).expect(404);
    await sellerB.get("/api/seller/orders/507f1f77bcf86cd799439011").expect(404);
    await sellerB.get("/api/seller/orders/not-an-id").expect(400);
  });

  it("shows nothing about the customer's account, the payment or the other sellers", async () => {
    const { c, a, sellerA } = await paidOrder();

    const detail = await sellerA.get(`/api/seller/orders/${a.id}`).expect(200);
    const list = await sellerA.get("/api/seller/orders").expect(200);

    for (const response of [detail, list]) {
      const text = JSON.stringify(response.body);
      expect(text).not.toContain(c.customer.email); // no customer email
      expect(text).not.toContain(c.customer.id); // no customer id
      expect(text).not.toContain(c.b.seller.storeName); // no other seller
      expect(text).not.toContain("Cotton Shirt"); // no other seller's products
      expect(text).not.toMatch(/PAY-|MOCKTX|"reference"|"email"/); // no payment references
    }
  });
});