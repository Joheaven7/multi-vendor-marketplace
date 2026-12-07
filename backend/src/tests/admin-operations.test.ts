import request from "supertest";
import { describe, expect, it } from "vitest";
import { Commission } from "../models/Commission";
import { Order } from "../models/Order";
import { Product } from "../models/Product";
import { ProductVariant } from "../models/ProductVariant";
import { Seller } from "../models/Seller";
import { SellerOrder } from "../models/SellerOrder";
import { transitionSellerOrder } from "../services/orders/order.service";
import { addisDayKey } from "../utils/dates";
import { app, createAdminAgent, createSellerUser, createUser, loginAs } from "./helpers";
import { addToCart, payBody, payNow, readyToPay } from "./shop-fixtures";

/**
 * One customer buys several times, and every seller order ends up in a known state:
 *
 *   1001  card   shoe x2 (A: 1,800) + shirt x1 (B: 500)   A delivered, B confirmed
 *   1002  cash   shoe x1 (A: 900)                          pending
 *   1003  card   shoe x1 (A: 900)                          cancelled by the customer
 *   1004  card   shoe x1 (A: 900)                          payment failed
 */
async function world() {
  const c = await readyToPay();

  await payNow(c.agent, payBody(c)).expect(201);
  const firstA = (await SellerOrder.findOne({ orderNumber: "1001-A" }))!;
  for (const to of ["PROCESSING", "SHIPPED", "DELIVERED"] as const) {
    await transitionSellerOrder({ sellerOrderId: firstA.id, to, actor: "SELLER", scope: { sellerId: c.a.seller.id } });
  }

  await addToCart(c.agent, c.shoeVariant.id, 1);
  await payNow(c.agent, payBody(c, { method: "CASH_ON_DELIVERY", expectedTotal: 1050 })).expect(201);

  await addToCart(c.agent, c.shoeVariant.id, 1);
  await payNow(c.agent, payBody(c, { expectedTotal: 1050 })).expect(201);
  const thirdA = (await SellerOrder.findOne({ orderNumber: "1003-A" }))!;
  await c.agent.post(`/api/seller-orders/${thirdA.id}/cancel`).send({}).expect(200);

  await addToCart(c.agent, c.shoeVariant.id, 1);
  await payNow(c.agent, payBody(c, { expectedTotal: 1050, simulate: "failed" })).expect(201);

  const numbered = async (orderNumber: string) => (await SellerOrder.findOne({ orderNumber }))!;
  return {
    c,
    admin: await createAdminAgent(),
    orderOne: (await Order.findOne({ orderNumber: "1001" }))!,
    orderFour: (await Order.findOne({ orderNumber: "1004" }))!,
    firstA,
    firstB: await numbered("1001-B"),
    fourthA: await numbered("1004-A"),
  };
}

const move = (admin: Awaited<ReturnType<typeof createAdminAgent>>, id: string, body: Record<string, unknown>) =>
  admin.patch(`/api/admin/seller-orders/${id}/status`).send(body);

const numbers = (rows: { orderNumber: string }[]) => rows.map((row) => row.orderNumber);

describe("access", () => {
  const unknownId = "507f1f77bcf86cd799439011";
  const endpoints = [
    ["get", "/api/admin/dashboard"],
    ["get", "/api/admin/orders"],
    ["get", `/api/admin/orders/${unknownId}`],
    ["patch", `/api/admin/seller-orders/${unknownId}/status`],
  ] as const;

  it.each(endpoints)("%s %s is for admins only", async (method, url) => {
    await request(app)[method](url).expect(401);

    const customer = await loginAs((await createUser()).email);
    await customer[method](url).expect(403);

    const seller = await loginAs((await createSellerUser("ACTIVE")).user.email);
    await seller[method](url).expect(403);
  });

  it("only accepts 7, 30 or 90 days on the dashboard", async () => {
    const admin = await createAdminAgent();

    for (const days of [7, 30, 90]) await admin.get(`/api/admin/dashboard?days=${days}`).expect(200);
    await admin.get("/api/admin/dashboard").expect(200);
    await admin.get("/api/admin/dashboard?days=5").expect(400);
  });
});

describe("GET /api/admin/dashboard", () => {
  it("is all zeros for an empty marketplace", async () => {
    const admin = await createAdminAgent();

    const { dashboard } = (await admin.get("/api/admin/dashboard").expect(200)).body.data;

    expect(dashboard.revenue).toEqual({ earnedInPeriod: 0, earnedTotal: 0, expected: 0 });
    expect(dashboard.sales).toEqual({ orders: 0, amount: 0 });
    expect(dashboard.orders.open).toBe(0);
    expect(dashboard.topSellers).toEqual([]);
    expect(dashboard.ordersByDay).toHaveLength(30);
  });

  it("adds up the whole marketplace and ignores cancelled and failed orders", async () => {
    const { c, admin } = await world();
    await createSellerUser("PENDING"); // an application waiting for approval
    await Product.updateOne({ _id: c.shirt._id }, { status: "PENDING_REVIEW" }); // a product waiting for review

    const { dashboard } = (await admin.get("/api/admin/dashboard").expect(200)).body.data;

    // Counted: 1001-A (1,800), 1001-B (500), 1002-A (900).
    expect(dashboard.sales).toEqual({ orders: 3, amount: 3200 });
    // Earned: the commission of the delivered 1001-A. Expected: 1001-B (50) and 1002-A (90).
    expect(dashboard.revenue).toEqual({ earnedInPeriod: 180, earnedTotal: 180, expected: 140 });
    expect(dashboard.orders).toEqual({
      open: 2,
      byStatus: {
        PENDING: 1,
        CONFIRMED: 1,
        PROCESSING: 0,
        SHIPPED: 0,
        DELIVERED: 1,
        CANCELLED: 1,
        FAILED: 1,
      },
    });
    // 1 buyer + 1 pending seller applicant (whose user role stays CUSTOMER until approved).
    expect(dashboard.people).toEqual({ totalCustomers: 2, newCustomers: 2, activeSellers: 2, newSellers: 3 });
    expect(dashboard.queues).toEqual({ sellersAwaitingApproval: 1, productsAwaitingReview: 1, failedPayments: 1 });
    expect(dashboard.ordersByDay.at(-1)).toEqual({ date: addisDayKey(new Date()), orders: 3, amount: 3200 });
    expect(dashboard.ordersByDay).toHaveLength(30);
  });

  it("ranks the sellers by sales", async () => {
    const { c, admin } = await world();

    const { dashboard } = (await admin.get("/api/admin/dashboard").expect(200)).body.data;

    expect(dashboard.topSellers).toEqual([
      expect.objectContaining({
        sellerId: c.a.seller.id,
        storeName: c.a.seller.storeName,
        orders: 2,
        amount: 2700,
        commission: 270,
      }),
      expect.objectContaining({ sellerId: c.b.seller.id, orders: 1, amount: 500, commission: 50 }),
    ]);
  });
});

describe("GET /api/admin/orders", () => {
  it("lists every seller order, failed payments included, newest first, with tab counts", async () => {
    const { c, admin } = await world();

    const body = (await admin.get("/api/admin/orders").expect(200)).body.data;

    expect(numbers(body.items)).toEqual(["1004-A", "1003-A", "1002-A", "1001-B", "1001-A"]);
    expect(body.counts).toEqual({
      ALL: 5,
      PENDING: 1,
      CONFIRMED: 1,
      PROCESSING: 0,
      SHIPPED: 0,
      DELIVERED: 1,
      CANCELLED: 1,
      FAILED: 1,
    });

    const delivered = body.items[4];
    expect(delivered).toMatchObject({
      parentOrderNumber: "1001",
      status: "DELIVERED",
      seller: { id: c.a.seller.id, storeName: c.a.seller.storeName },
      customerName: "Hanna Bekele",
      city: "Jimma",
      total: 1950,
      commissionAmount: 180,
      payment: { method: "MOCK_CARD", status: "SUCCESSFUL" },
    });
    expect(body.items[2].payment).toEqual({ method: "CASH_ON_DELIVERY", status: "PENDING" });
    expect(body.items[0].payment).toEqual({ method: "MOCK_CARD", status: "FAILED" });
  });

  it("filters by status and seller, searches by number and paginates", async () => {
    const { c, admin } = await world();
    const get = async (query: string) => (await admin.get(`/api/admin/orders${query}`).expect(200)).body.data;

    expect(numbers((await get("?status=FAILED")).items)).toEqual(["1004-A"]);
    expect(numbers((await get(`?sellerId=${c.b.seller.id}`)).items)).toEqual(["1001-B"]);
    expect(numbers((await get("?search=1002")).items)).toEqual(["1002-A"]);
    expect(numbers((await get("?search=1001")).items)).toEqual(["1001-B", "1001-A"]);
    expect((await get("?search=nothing")).items).toEqual([]);

    const page2 = await get("?limit=2&page=2");
    expect(numbers(page2.items)).toEqual(["1002-A", "1001-B"]);
    expect(page2.pagination).toMatchObject({ page: 2, limit: 2, total: 5, totalPages: 3 });
    expect((await get("?status=FAILED")).counts.ALL).toBe(5); // the tabs ignore the filter

    await admin.get("/api/admin/orders?status=NOPE").expect(400);
    await admin.get("/api/admin/orders?sellerId=not-an-id").expect(400);
    await admin.get("/api/admin/orders?limit=500").expect(400);
  });
});

describe("GET /api/admin/orders/:id", () => {
  it("shows the whole order: customer, payment, every seller's part and the history", async () => {
    const { c, admin, orderOne } = await world();

    const order = (await admin.get(`/api/admin/orders/${orderOne.id}`).expect(200)).body.data.order;

    expect(order).toMatchObject({
      orderNumber: "1001",
      status: "CONFIRMED", // the least advanced part: 1001-B is only confirmed
      total: 2600,
      customer: { id: c.customer.id, name: c.customer.name, email: c.customer.email },
      shippingAddress: { fullName: "Hanna Bekele", phone: "0911223344", city: "Jimma" },
      payment: { status: "SUCCESSFUL", method: "MOCK_CARD", amount: 2600 },
    });
    expect(order.payment.reference).toMatch(/^PAY-/);
    expect(order.sellerOrders).toHaveLength(2);

    const [a, b] = order.sellerOrders;
    expect(a).toMatchObject({
      orderNumber: "1001-A",
      status: "DELIVERED",
      seller: { storeName: c.a.seller.storeName },
      subtotal: 1800,
      total: 1950,
      commission: { ratePercent: 10, amount: 180, status: "EARNED" },
      nextActions: [],
    });
    expect(a.items[0]).toMatchObject({ productName: "Leather Shoe", quantity: 2, lineTotal: 1800 });
    expect(a.items[0].sku).toMatch(/^SKU-/);
    expect(b).toMatchObject({
      orderNumber: "1001-B",
      status: "CONFIRMED",
      commission: { amount: 50, status: "PENDING" },
      nextActions: ["PROCESSING", "CANCELLED"],
    });
    expect(b.timeline.map((t: { status: string }) => t.status)).toEqual(["PENDING", "CONFIRMED"]);
  });

  it("shows a failed payment to the admin", async () => {
    const { admin, orderFour } = await world();

    const order = (await admin.get(`/api/admin/orders/${orderFour.id}`).expect(200)).body.data.order;

    expect(order).toMatchObject({ orderNumber: "1004", status: "FAILED", payment: { status: "FAILED" } });
    expect(order.payment.failureReason).toMatch(/declined/i);
    expect(order.sellerOrders[0]).toMatchObject({ status: "FAILED", nextActions: [] });
  });

  it("is a 404 for an unknown order and a 400 for a bad id", async () => {
    const admin = await createAdminAgent();

    await admin.get("/api/admin/orders/507f1f77bcf86cd799439011").expect(404);
    await admin.get("/api/admin/orders/not-an-id").expect(400);
  });
});

describe("PATCH /api/admin/seller-orders/:id/status", () => {
  it("moves an order forward, records the admin and tells the seller and the customer", async () => {
    const { c, admin, orderOne, firstB } = await world();

    const res = await move(admin, firstB.id, { status: "PROCESSING", note: "Seller asked us to help" }).expect(200);

    const part = res.body.data.order.sellerOrders[1];
    expect(part).toMatchObject({ orderNumber: "1001-B", status: "PROCESSING", nextActions: ["SHIPPED"] });
    expect(part.timeline.at(-1)).toMatchObject({
      status: "PROCESSING",
      actor: "ADMIN",
      note: "Seller asked us to help",
      byName: expect.any(String),
    });

    // The seller and the customer both see that the admin did it.
    const asSeller = await (await loginAs(c.b.user.email)).get(`/api/seller/orders/${firstB.id}`).expect(200);
    expect(asSeller.body.data.order.timeline.at(-1)).toMatchObject({ actor: "ADMIN", note: "Seller asked us to help" });
    const asCustomer = await c.agent.get(`/api/orders/${orderOne.id}`).expect(200);
    expect(asCustomer.body.data.order.sellerOrders[1].timeline.at(-1)).toMatchObject({ actor: "ADMIN" });
  });

  it("cancels an order with a reason, gives the stock back and cancels the commission", async () => {
    const { c, admin, orderOne, firstB } = await world();
    expect((await ProductVariant.findById(c.shirtVariant.id))?.stock).toBe(3);

    const res = await move(admin, firstB.id, { status: "CANCELLED", note: "Seller could not supply it" }).expect(200);

    const part = res.body.data.order.sellerOrders[1];
    expect(part).toMatchObject({
      status: "CANCELLED",
      cancellationReason: "Seller could not supply it",
      commission: { status: "CANCELLED" },
      nextActions: [],
    });
    expect((await ProductVariant.findById(c.shirtVariant.id))?.stock).toBe(4); // back to the original
    expect(await Commission.findOne({ sellerOrder: firstB._id })).toMatchObject({ status: "CANCELLED" });
    expect((await Order.findById(orderOne.id))?.status).toBe("DELIVERED"); // only the delivered part is still active

    const asCustomer = await c.agent.get(`/api/orders/${orderOne.id}`).expect(200);
    expect(asCustomer.body.data.order.sellerOrders[1]).toMatchObject({
      status: "CANCELLED",
      cancellationReason: "Seller could not supply it",
    });
  });

  it("insists on a reason to cancel", async () => {
    const { admin, firstB } = await world();

    await move(admin, firstB.id, { status: "CANCELLED" }).expect(400);
    await move(admin, firstB.id, { status: "CANCELLED", note: "   " }).expect(400);
    await move(admin, firstB.id, { status: "CANCELLED", note: "x".repeat(301) }).expect(400);
    expect((await SellerOrder.findById(firstB.id))?.status).toBe("CONFIRMED");

    await move(admin, firstB.id, { status: "PROCESSING" }).expect(200); // other changes need no reason
  });

  it("refuses impossible steps (409) and statuses an admin may not set (400)", async () => {
    const { admin, firstA, firstB, fourthA } = await world();

    for (const body of [{ status: "FAILED" }, { status: "PENDING" }, { status: "NOPE" }, {}]) {
      await move(admin, firstB.id, body).expect(400);
    }

    const skipped = await move(admin, firstB.id, { status: "DELIVERED" }).expect(409);
    expect(skipped.body.error.code).toBe("INVALID_TRANSITION");

    // A finished or failed order cannot be reopened, even by an admin.
    await move(admin, firstA.id, { status: "PROCESSING" }).expect(409);
    await move(admin, firstA.id, { status: "CANCELLED", note: "Too late" }).expect(409);
    await move(admin, fourthA.id, { status: "CONFIRMED" }).expect(409);

    // Once the seller is preparing it, it can no longer be cancelled.
    await move(admin, firstB.id, { status: "PROCESSING" }).expect(200);
    await move(admin, firstB.id, { status: "CANCELLED", note: "Changed mind" }).expect(409);

    expect((await SellerOrder.findById(firstA.id))?.status).toBe("DELIVERED");
    expect((await SellerOrder.findById(fourthA.id))?.status).toBe("FAILED");
  });

  it("is a 404 for an unknown order", async () => {
    const admin = await createAdminAgent();

    await move(admin, "507f1f77bcf86cd799439011", { status: "PROCESSING" }).expect(404);
    await move(admin, "not-an-id", { status: "PROCESSING" }).expect(400);
  });

  it("works even when the seller has been suspended", async () => {
    const { c, admin, firstB } = await world();
    await Seller.updateOne({ _id: c.b.seller._id }, { status: "SUSPENDED" });

    await (await loginAs(c.b.user.email))
      .patch(`/api/seller/orders/${firstB.id}/status`)
      .send({ status: "PROCESSING" })
      .expect(403); // the seller can no longer act...

    await move(admin, firstB.id, { status: "PROCESSING" }).expect(200); // ...the admin can
  });
});