import request from "supertest";
import { describe, expect, it } from "vitest";
import { Commission } from "../models/Commission";
import { Order } from "../models/Order";
import { Payment } from "../models/Payment";
import { Product } from "../models/Product";
import { ProductVariant } from "../models/ProductVariant";
import { Seller } from "../models/Seller";
import { SellerOrder } from "../models/SellerOrder";
import { app, createAdminAgent, createUser, loginAs, type Agent } from "./helpers";
import { payBody, payNow, readyToPay } from "./shop-fixtures";

/** A placed order from two sellers (1001-A and 1001-B), and a signed-in client for each seller. */
async function placed(method: "MOCK_CARD" | "CASH_ON_DELIVERY") {
  const c = await readyToPay();
  await payNow(c.agent, payBody(c, { method })).expect(201);

  const [a, b] = await SellerOrder.find({ seller: { $in: [c.a.seller._id, c.b.seller._id] } }).sort({
    orderNumber: 1,
  });
  const sellerA = await loginAs(c.a.user.email);
  const sellerB = await loginAs(c.b.user.email);
  return { c, a, b, sellerA, sellerB };
}

/** Paid by card: both seller orders are CONFIRMED. */
const paidOrder = () => placed("MOCK_CARD");
/** Cash on delivery: both seller orders are PENDING and the seller must confirm them. */
const cashOrder = () => placed("CASH_ON_DELIVERY");

const move = (agent: Agent, id: string, status: string, note?: string) =>
  agent.patch(`/api/seller/orders/${id}/status`).send(note === undefined ? { status } : { status, note });

const cancel = (agent: Agent, id: string, reason?: string) =>
  agent.post(`/api/seller-orders/${id}/cancel`).send(reason === undefined ? {} : { reason });

const stockOf = async (variantId: string) => (await ProductVariant.findById(variantId))?.stock;

describe("seller: PATCH /api/seller/orders/:id/status", () => {
  it("needs a signed-in, active seller", async () => {
    const { c, a, sellerA } = await cashOrder();
    const url = `/api/seller/orders/${a.id}/status`;

    await request(app).patch(url).send({ status: "CONFIRMED" }).expect(401);
    await c.agent.patch(url).send({ status: "CONFIRMED" }).expect(403); // the buyer is not a seller

    await Seller.updateOne({ _id: c.a.seller._id }, { status: "SUSPENDED" });
    const res = await move(sellerA, a.id, "CONFIRMED").expect(403);
    expect(res.body.error.code).toBe("SELLER_NOT_ACTIVE");
    expect((await SellerOrder.findById(a.id))?.status).toBe("PENDING");
  });

  it("moves a cash on delivery order through the whole lifecycle and tells the customer", async () => {
    const { c, a, b, sellerA, sellerB } = await cashOrder();

    const steps = [
      ["CONFIRMED", ["PROCESSING"]],
      ["PROCESSING", ["SHIPPED"]],
      ["SHIPPED", ["DELIVERED"]],
      ["DELIVERED", []],
    ] as const;

    for (const [status, nextActions] of steps) {
      const res = await move(sellerA, a.id, status, `Now ${status}`).expect(200);
      expect(res.body.data.order).toMatchObject({ orderNumber: "1001-A", status, nextActions });
    }

    const done = await SellerOrder.findById(a.id);
    expect(done?.statusHistory.map((h) => h.status)).toEqual([
      "PENDING",
      "CONFIRMED",
      "PROCESSING",
      "SHIPPED",
      "DELIVERED",
    ]);
    expect(done?.statusHistory.at(-1)).toMatchObject({ actor: "SELLER", note: "Now DELIVERED" });
    expect(done?.statusHistory.at(-1)?.by?.toString()).toBe(c.a.user.id);
    expect(await Commission.findOne({ sellerOrder: a._id })).toMatchObject({ status: "EARNED" });

    // The other seller has not finished, so the whole order is not delivered yet.
    expect((await Order.findOne())?.status).toBe("PENDING");

    for (const [status] of steps) await move(sellerB, b.id, status).expect(200);
    const order = (await Order.findOne())!;
    expect(order.status).toBe("DELIVERED");

    // The customer sees the seller's notes in the timeline.
    const detail = await c.agent.get(`/api/orders/${order.id}`).expect(200);
    const timeline = detail.body.data.order.sellerOrders[0].timeline;
    expect(timeline.map((t: { status: string }) => t.status)).toEqual([
      "PENDING",
      "CONFIRMED",
      "PROCESSING",
      "SHIPPED",
      "DELIVERED",
    ]);
    expect(timeline[3]).toMatchObject({ status: "SHIPPED", actor: "SELLER", note: "Now SHIPPED" });
    expect(detail.body.data.order.status).toBe("DELIVERED");
  });

  it("trims the note and ignores a blank one, and refuses one that is too long", async () => {
    const { a, sellerA } = await paidOrder();

    await move(sellerA, a.id, "PROCESSING", "   Packing it now   ").expect(200);
    await move(sellerA, a.id, "SHIPPED", "   ").expect(200);
    await move(sellerA, a.id, "DELIVERED", "x".repeat(301)).expect(400);

    const history = (await SellerOrder.findById(a.id))!.statusHistory;
    expect(history.find((h) => h.status === "PROCESSING")?.note).toBe("Packing it now");
    expect(history.find((h) => h.status === "SHIPPED")?.note).toBeUndefined();
  });

  it("refuses changes a seller may not make (403)", async () => {
    const paid = await paidOrder();
    const cancelByAdmin = await move(paid.sellerA, paid.a.id, "CANCELLED").expect(403);
    expect(cancelByAdmin.body.error.code).toBe("TRANSITION_NOT_ALLOWED");
    expect((await SellerOrder.findById(paid.a.id))?.status).toBe("CONFIRMED");
    expect(await stockOf(paid.c.shoeVariant.id)).toBe(8); // nothing was given back

    const cash = await cashOrder();
    const failIt = await move(cash.sellerA, cash.a.id, "FAILED").expect(403);
    expect(failIt.body.error.code).toBe("TRANSITION_NOT_ALLOWED");
  });

  it("refuses impossible changes (409)", async () => {
    const { a, sellerA } = await paidOrder(); // CONFIRMED

    for (const status of ["SHIPPED", "DELIVERED", "CONFIRMED", "PENDING"]) {
      const res = await move(sellerA, a.id, status).expect(409);
      expect(res.body.error.code).toBe("INVALID_TRANSITION");
    }

    for (const status of ["PROCESSING", "SHIPPED", "DELIVERED"]) await move(sellerA, a.id, status).expect(200);
    const backwards = await move(sellerA, a.id, "PROCESSING").expect(409);
    expect(backwards.body.error.code).toBe("INVALID_TRANSITION");
  });

  it("validates the request", async () => {
    const { a, sellerA } = await paidOrder();

    await move(sellerA, a.id, "NOPE").expect(400);
    await sellerA.patch(`/api/seller/orders/${a.id}/status`).send({}).expect(400);
    await sellerA.patch(`/api/seller/orders/${a.id}/status`).send({ status: 5 }).expect(400);
    await sellerA.patch("/api/seller/orders/not-an-id/status").send({ status: "PROCESSING" }).expect(400);
  });

  it("only works on the seller's own orders (404 for anyone else's)", async () => {
    const { a, b, sellerA, sellerB } = await cashOrder();

    await move(sellerB, a.id, "CONFIRMED").expect(404);
    await move(sellerA, b.id, "CONFIRMED").expect(404);
    await move(sellerA, "507f1f77bcf86cd799439011", "CONFIRMED").expect(404);

    expect((await SellerOrder.findById(a.id))?.status).toBe("PENDING");
    expect((await SellerOrder.findById(b.id))?.status).toBe("PENDING");
    await move(sellerA, a.id, "CONFIRMED").expect(200); // the right seller still can
  });

  it("does not work on an order whose payment failed", async () => {
    const c = await readyToPay();
    await payNow(c.agent, payBody(c, { simulate: "failed" })).expect(201);

    const failed = (await SellerOrder.findOne({ seller: c.a.seller._id }))!;
    expect(failed.status).toBe("FAILED");

    await move(await loginAs(c.a.user.email), failed.id, "CONFIRMED").expect(404);
  });

  it("cannot move an order the customer has cancelled", async () => {
    const { c, a, sellerA } = await paidOrder();
    await cancel(c.agent, a.id).expect(200);

    const res = await move(sellerA, a.id, "PROCESSING").expect(409);
    expect(res.body.error.code).toBe("INVALID_TRANSITION");
  });

  it("applies a double click once", async () => {
    const { a, sellerA } = await paidOrder();

    const results = await Promise.all([move(sellerA, a.id, "PROCESSING"), move(sellerA, a.id, "PROCESSING")]);

    expect(results.map((result) => result.status).sort()).toEqual([200, 409]);
    const history = (await SellerOrder.findById(a.id))!.statusHistory;
    expect(history.filter((h) => h.status === "PROCESSING")).toHaveLength(1);
  });
});

describe("customer: POST /api/seller-orders/:id/cancel", () => {
  it("needs a signed-in customer or seller", async () => {
    const { a } = await paidOrder();

    await request(app).post(`/api/seller-orders/${a.id}/cancel`).send({}).expect(401);
    const admin = await createAdminAgent();
    await admin.post(`/api/seller-orders/${a.id}/cancel`).send({}).expect(403);
  });

  it("cancels one seller's part, gives its stock back and cancels its commission", async () => {
    const { c, a, b } = await paidOrder();

    const res = await cancel(c.agent, a.id, "Changed my mind").expect(200);
    const order = res.body.data.order;

    expect(order.status).toBe("CONFIRMED"); // the other seller's part is still active
    expect(order.sellerOrders[0]).toMatchObject({
      orderNumber: "1001-A",
      status: "CANCELLED",
      canCancel: false,
      cancellationReason: "Changed my mind",
    });
    expect(order.sellerOrders[1]).toMatchObject({ orderNumber: "1001-B", status: "CONFIRMED", canCancel: true });
    expect(order.sellerOrders[0].timeline.at(-1)).toMatchObject({
      status: "CANCELLED",
      actor: "CUSTOMER",
      note: "Changed my mind",
    });

    expect(await stockOf(c.shoeVariant.id)).toBe(10); // back to the original
    expect(await stockOf(c.shirtVariant.id)).toBe(3); // the other seller's part is untouched
    expect(await Product.findById(c.shoe.id)).toMatchObject({ totalStock: 10, soldCount: 0 });
    expect(await Commission.findOne({ sellerOrder: a._id })).toMatchObject({ status: "CANCELLED" });
    expect(await Commission.findOne({ sellerOrder: b._id })).toMatchObject({ status: "PENDING" });
    expect((await Payment.findOne())?.status).toBe("SUCCESSFUL"); // refunds are not automated yet
  });

  it("cancels the whole order once every part is cancelled", async () => {
    const { c, a, b } = await paidOrder();

    await cancel(c.agent, a.id).expect(200);
    const res = await cancel(c.agent, b.id).expect(200);

    expect(res.body.data.order.status).toBe("CANCELLED");
    expect(await stockOf(c.shoeVariant.id)).toBe(10);
    expect(await stockOf(c.shirtVariant.id)).toBe(4);
  });

  it("can cancel a cash on delivery order that the seller has not confirmed yet", async () => {
    const { c, a } = await cashOrder();

    const res = await cancel(c.agent, a.id).expect(200);
    expect(res.body.data.order.sellerOrders[0].status).toBe("CANCELLED");
    expect(await stockOf(c.shoeVariant.id)).toBe(10);
  });

  it("is not possible once the seller has started preparing the order, or twice", async () => {
    const { c, a, b, sellerA } = await paidOrder();
    await move(sellerA, a.id, "PROCESSING").expect(200);

    const late = await cancel(c.agent, a.id).expect(409);
    expect(late.body.error.code).toBe("INVALID_TRANSITION");
    expect(await stockOf(c.shoeVariant.id)).toBe(8);

    await cancel(c.agent, b.id).expect(200);
    const twice = await cancel(c.agent, b.id).expect(409);
    expect(twice.body.error.code).toBe("INVALID_TRANSITION");
    expect(await stockOf(c.shirtVariant.id)).toBe(4); // given back once, not twice
  });

  it("is a 404 for anyone but the customer who placed the order", async () => {
    const { c, a, sellerA, sellerB } = await paidOrder();
    const stranger = await loginAs((await createUser()).email);

    await cancel(stranger, a.id).expect(404);
    await cancel(sellerA, a.id).expect(404); // the seller cannot cancel through the customer route
    await cancel(sellerB, a.id).expect(404);
    await cancel(c.agent, "507f1f77bcf86cd799439011").expect(404);
    await cancel(c.agent, "not-an-id").expect(400);

    expect((await SellerOrder.findById(a.id))?.status).toBe("CONFIRMED");
    expect(await stockOf(c.shoeVariant.id)).toBe(8);
  });

  it("does not work on an order whose payment failed", async () => {
    const c = await readyToPay();
    await payNow(c.agent, payBody(c, { simulate: "failed" })).expect(201);
    const failed = (await SellerOrder.findOne())!;

    await cancel(c.agent, failed.id).expect(404);
  });

  it("validates the reason", async () => {
    const { c, a } = await paidOrder();

    await cancel(c.agent, a.id, "x".repeat(301)).expect(400);
    expect((await SellerOrder.findById(a.id))?.status).toBe("CONFIRMED");

    await cancel(c.agent, a.id, "   ").expect(200); // a blank reason is simply no reason
    expect((await SellerOrder.findById(a.id))?.cancellationReason).toBeUndefined();
  });

  it("still works when the seller has been suspended", async () => {
    const { c, a, sellerA } = await paidOrder();
    await Seller.updateOne({ _id: c.a.seller._id }, { status: "SUSPENDED" });

    await move(sellerA, a.id, "PROCESSING").expect(403); // the seller can no longer process it...
    await cancel(c.agent, a.id).expect(200); // ...but the customer is not trapped
    expect(await stockOf(c.shoeVariant.id)).toBe(10);
  });
});

describe("a customer and a seller acting at the same moment", () => {
  it("lets only one of two conflicting changes win, and keeps the stock consistent", async () => {
    const { c, a, sellerA } = await paidOrder();

    const [cancelled, processed] = await Promise.all([cancel(c.agent, a.id), move(sellerA, a.id, "PROCESSING")]);

    expect([cancelled.status, processed.status].sort()).toEqual([200, 409]);

    const final = (await SellerOrder.findById(a.id))!;
    if (final.status === "CANCELLED") {
      expect(await stockOf(c.shoeVariant.id)).toBe(10);
    } else {
      expect(final.status).toBe("PROCESSING");
      expect(await stockOf(c.shoeVariant.id)).toBe(8);
    }
    // Whatever won, there is no half-applied change: exactly one new entry in the history.
    expect(final.statusHistory).toHaveLength(3);
  });
});