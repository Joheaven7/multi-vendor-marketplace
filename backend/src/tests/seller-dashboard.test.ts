import request from "supertest";
import { describe, expect, it } from "vitest";
import { LOW_STOCK_THRESHOLD } from "../constants/stock";
import { Commission } from "../models/Commission";
import { Product } from "../models/Product";
import { ProductVariant } from "../models/ProductVariant";
import { SellerOrder } from "../models/SellerOrder";
import { transitionSellerOrder } from "../services/orders/order.service";
import { addisDayKey } from "../utils/dates";
import { app, createSellerUser, createUser, loginAs } from "./helpers";
import { addProduct } from "./public-fixtures";
import { addToCart, payBody, payNow, readyToPay } from "./shop-fixtures";

/**
 * One customer buys several times, and every seller order ends up in a known state:
 *
 *   1001  card   shoe x2 (A: 1,800) + shirt x1 (B: 500)   A delivered, B confirmed
 *   1002  cash   shoe x1 (A: 900)                          pending
 *   1003  card   shoe x1 (A: 900)                          cancelled by the customer
 *   1004  card   shoe x1 (A: 900)                          payment failed
 *
 * With a 10% commission and a 150 ETB delivery fee per seller order, seller A has:
 *   earned   1,800 - 180 + 150 = 1,770 (1001-A)
 *   pending    900 -  90 + 150 =   960 (1002-A)
 */
async function world() {
  const c = await readyToPay();
  const seller = (id: string) => ({ sellerId: id });

  await payNow(c.agent, payBody(c)).expect(201);
  const first = (await SellerOrder.findOne({ orderNumber: "1001-A" }))!;
  for (const to of ["PROCESSING", "SHIPPED", "DELIVERED"] as const) {
    await transitionSellerOrder({ sellerOrderId: first.id, to, actor: "SELLER", scope: seller(c.a.seller.id) });
  }

  await addToCart(c.agent, c.shoeVariant.id, 1);
  await payNow(c.agent, payBody(c, { method: "CASH_ON_DELIVERY", expectedTotal: 1050 })).expect(201);

  await addToCart(c.agent, c.shoeVariant.id, 1);
  await payNow(c.agent, payBody(c, { expectedTotal: 1050 })).expect(201);
  const third = (await SellerOrder.findOne({ orderNumber: "1003-A" }))!;
  await c.agent.post(`/api/seller-orders/${third.id}/cancel`).send({}).expect(200);

  await addToCart(c.agent, c.shoeVariant.id, 1);
  await payNow(c.agent, payBody(c, { expectedTotal: 1050, simulate: "failed" })).expect(201);

  return {
    c,
    sellerA: await loginAs(c.a.user.email),
    sellerB: await loginAs(c.b.user.email),
  };
}

const dayKey = (daysAgo: number) => addisDayKey(new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000));

/** Pretends an order was placed some days ago (the clock cannot be set through the API). */
const backdate = (sellerOrderId: string, daysAgo: number) =>
  SellerOrder.collection.updateOne(
    { _id: new (SellerOrder.base.Types.ObjectId)(sellerOrderId) },
    { $set: { createdAt: new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000) } },
  );

describe("access", () => {
  it("is for active sellers only, on both endpoints", async () => {
    for (const url of ["/api/seller/dashboard", "/api/seller/earnings"]) {
      await request(app).get(url).expect(401);

      const customer = await loginAs((await createUser()).email);
      await customer.get(url).expect(403);

      const pending = await createSellerUser("PENDING");
      await (await loginAs(pending.user.email)).get(url).expect(403);

      const suspended = await createSellerUser("SUSPENDED");
      const res = await (await loginAs(suspended.user.email)).get(url).expect(403);
      expect(res.body.error.code).toBe("SELLER_NOT_ACTIVE");
    }
  });

  it("only accepts 7, 30 or 90 days", async () => {
    const seller = await loginAs((await createSellerUser("ACTIVE")).user.email);

    for (const days of [7, 30, 90]) await seller.get(`/api/seller/dashboard?days=${days}`).expect(200);
    await seller.get("/api/seller/dashboard").expect(200); // 30 by default
    for (const days of ["5", "0", "-7", "abc", "30.5"]) {
      await seller.get(`/api/seller/dashboard?days=${days}`).expect(400);
    }
  });
});

describe("GET /api/seller/dashboard", () => {
  it("is all zeros for a seller without orders", async () => {
    const seller = await loginAs((await createSellerUser("ACTIVE")).user.email);

    const { dashboard } = (await seller.get("/api/seller/dashboard").expect(200)).body.data;

    expect(dashboard.orders).toEqual({ toHandle: 0, open: { PENDING: 0, CONFIRMED: 0, PROCESSING: 0, SHIPPED: 0 } });
    expect(dashboard.sales).toEqual({ orders: 0, itemsSold: 0, amount: 0 });
    expect(dashboard.earnings).toEqual({ earnedInPeriod: 0, earnedTotal: 0, pending: 0 });
    expect(dashboard.topProducts).toEqual([]);
    expect(dashboard.salesByDay).toHaveLength(30);
    expect(dashboard.salesByDay.every((day: { orders: number; amount: number }) => day.orders === 0 && day.amount === 0)).toBe(
      true,
    );
  });

  it("adds up the real orders and ignores cancelled and failed ones", async () => {
    const { sellerA } = await world();

    const { dashboard } = (await sellerA.get("/api/seller/dashboard").expect(200)).body.data;

    // Open: only 1002-A is waiting. 1001-A is delivered, 1003-A cancelled, 1004-A failed.
    expect(dashboard.orders).toEqual({ toHandle: 1, open: { PENDING: 1, CONFIRMED: 0, PROCESSING: 0, SHIPPED: 0 } });
    // Counted: 1001-A (1,800) and 1002-A (900), which is 3 shoes.
    expect(dashboard.sales).toEqual({ orders: 2, itemsSold: 3, amount: 2700 });
    expect(dashboard.earnings).toEqual({ earnedInPeriod: 1770, earnedTotal: 1770, pending: 960 });
    expect(dashboard.topProducts).toEqual([
      expect.objectContaining({ name: "Leather Shoe", slug: expect.any(String), unitsSold: 3, amount: 2700 }),
    ]);
    expect(dashboard.catalog.products).toEqual({
      DRAFT: 0,
      PENDING_REVIEW: 0,
      PUBLISHED: 1,
      REJECTED: 0,
      HIDDEN: 0,
    });
    expect(dashboard.period.days).toBe(30);
  });

  it("shows each seller only their own numbers", async () => {
    const { sellerA, sellerB } = await world();

    const { dashboard } = (await sellerB.get("/api/seller/dashboard").expect(200)).body.data;

    // Seller B only has 1001-B (a shirt, 500 ETB, confirmed): 500 - 50 + 150 = 600 pending.
    expect(dashboard.orders).toEqual({ toHandle: 1, open: { PENDING: 0, CONFIRMED: 1, PROCESSING: 0, SHIPPED: 0 } });
    expect(dashboard.sales).toEqual({ orders: 1, itemsSold: 1, amount: 500 });
    expect(dashboard.earnings).toEqual({ earnedInPeriod: 0, earnedTotal: 0, pending: 600 });
    expect(dashboard.topProducts.map((product: { name: string }) => product.name)).toEqual(["Cotton Shirt"]);
    expect(JSON.stringify(dashboard)).not.toContain("Leather Shoe");

    const a = (await sellerA.get("/api/seller/dashboard").expect(200)).body.data.dashboard;
    expect(JSON.stringify(a)).not.toContain("Cotton Shirt");
  });

  it("groups sales by Ethiopian day and fills the days without sales", async () => {
    const { sellerA } = await world();

    const { dashboard } = (await sellerA.get("/api/seller/dashboard?days=7").expect(200)).body.data;

    expect(dashboard.salesByDay).toHaveLength(7);
    expect(dashboard.salesByDay.at(-1)).toEqual({ date: dayKey(0), orders: 2, amount: 2700 });
    const others = dashboard.salesByDay.slice(0, -1);
    expect(others.every((day: { orders: number }) => day.orders === 0)).toBe(true);
    const dates = dashboard.salesByDay.map((day: { date: string }) => day.date);
    expect(dates).toEqual([...dates].sort()); // oldest first
  });

  it("respects the chosen period", async () => {
    const { sellerA } = await world();
    const pending = (await SellerOrder.findOne({ orderNumber: "1002-A" }))!;
    const delivered = (await SellerOrder.findOne({ orderNumber: "1001-A" }))!;

    await backdate(pending.id, 3); // three days ago
    await backdate(delivered.id, 40); // forty days ago
    await Commission.collection.updateOne(
      { sellerOrder: delivered._id },
      { $set: { earnedAt: new Date(Date.now() - 40 * 24 * 60 * 60 * 1000) } },
    );

    const get = async (days: number) =>
      (await sellerA.get(`/api/seller/dashboard?days=${days}`).expect(200)).body.data.dashboard;

    const week = await get(7);
    expect(week.sales).toEqual({ orders: 1, itemsSold: 1, amount: 900 });
    expect(week.salesByDay.find((day: { date: string }) => day.date === dayKey(3))).toEqual({
      date: dayKey(3),
      orders: 1,
      amount: 900,
    });
    expect(week.earnings.earnedInPeriod).toBe(0);
    expect(week.earnings.earnedTotal).toBe(1770); // all time, whatever the period

    const month = await get(30);
    expect(month.sales).toEqual({ orders: 1, itemsSold: 1, amount: 900 }); // the 40-day-old order is out

    const quarter = await get(90);
    expect(quarter.sales).toEqual({ orders: 2, itemsSold: 3, amount: 2700 });
    expect(quarter.earnings.earnedInPeriod).toBe(1770);
    expect(quarter.salesByDay.find((day: { date: string }) => day.date === dayKey(40))).toEqual({
      date: dayKey(40),
      orders: 1,
      amount: 1800,
    });
  });

  it("flags low and out-of-stock items of published products, lowest first", async () => {
    const c = await readyToPay();
    const seller = await loginAs(c.a.user.email);
    const belt = await addProduct(c.a.seller._id, c.shoeCategory._id, { name: "Sold Out Belt", price: 300, stock: 9 });
    const beltVariant = (await ProductVariant.findOne({ product: belt._id }))!;

    await ProductVariant.updateOne({ _id: c.shoeVariant._id }, { stock: LOW_STOCK_THRESHOLD });
    await ProductVariant.updateOne({ _id: beltVariant._id }, { stock: 0 });

    const { catalog } = (await seller.get("/api/seller/dashboard").expect(200)).body.data.dashboard;

    expect(catalog).toMatchObject({ lowStock: 1, outOfStock: 1, lowStockThreshold: LOW_STOCK_THRESHOLD });
    expect(catalog.lowStockItems.map((item: { productName: string; stock: number }) => [item.productName, item.stock])).toEqual([
      ["Sold Out Belt", 0],
      ["Leather Shoe", LOW_STOCK_THRESHOLD],
    ]);
    expect(catalog.lowStockItems[0].sku).toMatch(/^SKU-/);

    // Plenty of stock again: nothing to report.
    await ProductVariant.updateMany({}, { stock: LOW_STOCK_THRESHOLD + 1 });
    const calm = (await seller.get("/api/seller/dashboard").expect(200)).body.data.dashboard.catalog;
    expect(calm).toMatchObject({ lowStock: 0, outOfStock: 0, lowStockItems: [] });

    // Each product uses its own lowStockThreshold: a product with threshold 10 at stock 8 counts as low,
    // while a product with threshold 2 at stock 3 does not.
    await Product.updateOne({ _id: c.shoe._id }, { lowStockThreshold: 2 });
    await Product.updateOne({ _id: belt._id }, { lowStockThreshold: 10 });
    await ProductVariant.updateOne({ _id: c.shoeVariant._id }, { stock: 3 });
    await ProductVariant.updateOne({ _id: beltVariant._id }, { stock: 8 });

    const custom = (await seller.get("/api/seller/dashboard").expect(200)).body.data.dashboard.catalog;
    expect(custom).toMatchObject({ lowStock: 1, outOfStock: 0 });
    expect(custom.lowStockItems).toHaveLength(1);
    expect(custom.lowStockItems[0]).toMatchObject({
      productName: "Sold Out Belt",
      stock: 8,
      lowStockThreshold: 10,
    });
  });
});

describe("GET /api/seller/earnings", () => {
  it("shows the totals and one record per seller order, newest first", async () => {
    const { sellerA } = await world();

    const body = (await sellerA.get("/api/seller/earnings").expect(200)).body.data;

    expect(body.totals).toEqual({
      earned: { amount: 1770, count: 1 },
      pending: { amount: 960, count: 1 },
      cancelled: { count: 1 }, // 1003-A. The failed payment (1004-A) is not an order.
    });
    expect(
      body.items.map((item: { orderNumber: string; status: string; youEarn: number }) => [
        item.orderNumber,
        item.status,
        item.youEarn,
      ]),
    ).toEqual([
      ["1003-A", "CANCELLED", 0],
      ["1002-A", "PENDING", 960],
      ["1001-A", "EARNED", 1770],
    ]);

    const earned = body.items[2];
    expect(earned).toMatchObject({
      orderStatus: "DELIVERED",
      itemsAmount: 1800,
      commissionRatePercent: 10,
      commissionAmount: 180,
      deliveryFee: 150,
    });
    expect(earned.earnedAt).toEqual(expect.any(String));
    expect(body.items[1].earnedAt).toBeNull();
  });

  it("filters by status and paginates, while the totals stay the same", async () => {
    const { sellerA } = await world();

    const pending = (await sellerA.get("/api/seller/earnings?status=PENDING").expect(200)).body.data;
    expect(pending.items.map((item: { orderNumber: string }) => item.orderNumber)).toEqual(["1002-A"]);
    expect(pending.totals.earned.amount).toBe(1770);

    const second = (await sellerA.get("/api/seller/earnings?limit=1&page=2").expect(200)).body.data;
    expect(second.items.map((item: { orderNumber: string }) => item.orderNumber)).toEqual(["1002-A"]);
    expect(second.pagination).toMatchObject({ page: 2, limit: 1, total: 3, totalPages: 3 });

    await sellerA.get("/api/seller/earnings?status=NOPE").expect(400);
    await sellerA.get("/api/seller/earnings?limit=500").expect(400);
  });

  it("shows each seller only their own records", async () => {
    const { sellerB } = await world();

    const body = (await sellerB.get("/api/seller/earnings").expect(200)).body.data;

    expect(body.items.map((item: { orderNumber: string }) => item.orderNumber)).toEqual(["1001-B"]);
    expect(body.totals).toEqual({
      earned: { amount: 0, count: 0 },
      pending: { amount: 600, count: 1 },
      cancelled: { count: 0 },
    });
  });

  it("is empty for a seller without orders", async () => {
    const seller = await loginAs((await createSellerUser("ACTIVE")).user.email);

    const body = (await seller.get("/api/seller/earnings").expect(200)).body.data;
    expect(body.items).toEqual([]);
    expect(body.totals).toEqual({
      earned: { amount: 0, count: 0 },
      pending: { amount: 0, count: 0 },
      cancelled: { count: 0 },
    });
  });
});