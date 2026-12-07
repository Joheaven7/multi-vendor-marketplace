import request from "supertest";
import { describe, expect, it } from "vitest";
import { Seller } from "../models/Seller";
import { SellerOrder } from "../models/SellerOrder";
import { transitionSellerOrder } from "../services/orders/order.service";
import { app, createAdminAgent, createUser, loginAs } from "./helpers";
import { payBody, payNow, readyToPay } from "./shop-fixtures";

/** Customer buys 2 shoes (seller A, 1,800) and 1 shirt (seller B, 500). Seller A delivers the shoes. */
async function sales() {
  const c = await readyToPay();
  await payNow(c.agent, payBody(c)).expect(201);
  const partA = (await SellerOrder.findOne({ orderNumber: "1001-A" }))!;
  for (const to of ["PROCESSING", "SHIPPED", "DELIVERED"] as const) {
    await transitionSellerOrder({ sellerOrderId: partA.id, to, actor: "SELLER", scope: { sellerId: c.a.seller.id } });
  }
  return {
    c,
    sellerA: await loginAs(c.a.user.email),
    sellerB: await loginAs(c.b.user.email),
    admin: await createAdminAgent(),
  };
}

describe("seller store profile", () => {
  it("is for active sellers only", async () => {
    await request(app).get("/api/seller/store").expect(401);
    const customer = await loginAs((await createUser()).email);
    await customer.get("/api/seller/store").expect(403);
  });

  it("changes the name and description, and keeps the store link", async () => {
    const { c, sellerA } = await sales();
    const before = (await sellerA.get("/api/seller/store").expect(200)).body.data.store;
    expect(before).toMatchObject({ storeName: c.a.seller.storeName, slug: c.a.seller.slug });

    const res = await sellerA
      .put("/api/seller/store")
      .send({ storeName: "Renamed Sneaker House", description: "New description" })
      .expect(200);
    expect(res.body.data.store).toMatchObject({
      storeName: "Renamed Sneaker House",
      slug: c.a.seller.slug,
      description: "New description",
    });
    expect((await Seller.findById(c.a.seller.id))?.storeName).toBe("Renamed Sneaker House");
  });

  it("clears the description when it is left blank, and validates the name", async () => {
    const { sellerA } = await sales();

    const cleared = await sellerA.put("/api/seller/store").send({ storeName: "Shoe House", description: "" }).expect(200);
    expect(cleared.body.data.store.description).toBe("");

    await sellerA.put("/api/seller/store").send({ storeName: "ab", description: "" }).expect(400);
    await sellerA.put("/api/seller/store").send({ storeName: "x".repeat(61), description: "" }).expect(400);
  });

  it("refuses changes from a suspended seller", async () => {
    const { c, sellerA } = await sales();
    await Seller.updateOne({ _id: c.a.seller._id }, { status: "SUSPENDED" });

    const res = await sellerA.put("/api/seller/store").send({ storeName: "Blocked Name", description: "" }).expect(403);
    expect(res.body.error.code).toBe("SELLER_NOT_ACTIVE");
  });
});

describe("seller business settings", () => {
  it("shows and changes the business details", async () => {
    const { sellerA } = await sales();

    const res = await sellerA
      .put("/api/seller/settings")
      .send({
        businessName: "Abebe Shoes PLC",
        phone: "0911223344",
        tinNumber: "0012345678",
        address: { region: "Oromia", city: "Jimma", subcity: "", details: "Near the stadium" },
      })
      .expect(200);
    expect(res.body.data.settings).toMatchObject({
      businessName: "Abebe Shoes PLC",
      tinNumber: "0012345678",
      address: { region: "Oromia", city: "Jimma", subcity: "", details: "Near the stadium" },
    });

    const read = (await sellerA.get("/api/seller/settings").expect(200)).body.data.settings;
    expect(read.businessName).toBe("Abebe Shoes PLC");
  });

  it("rejects an invalid TIN and a missing region", async () => {
    const { sellerA } = await sales();
    const base = { businessName: "Abebe Shoes", phone: "0911223344", address: { region: "Oromia", city: "Jimma" } };

    await sellerA.put("/api/seller/settings").send({ ...base, tinNumber: "123" }).expect(400);
    await sellerA.put("/api/seller/settings").send({ ...base, address: { city: "Jimma" } }).expect(400);
  });

  it("is closed to customers and admins", async () => {
    const { c, admin } = await sales();
    await c.agent.get("/api/seller/settings").expect(403);
    await admin.get("/api/seller/settings").expect(403);
  });
});

describe("seller analytics", () => {
  it("adds up the sales and lists each product with its units, revenue and stock", async () => {
    const { c, sellerA, sellerB } = await sales();

    const a = (await sellerA.get("/api/seller/analytics").expect(200)).body.data.analytics;
    expect(a.totals).toMatchObject({ orders: 1, itemsSold: 2, amount: 1800 });
    expect(a.products).toEqual([
      expect.objectContaining({ name: "Leather Shoe", unitsSold: 2, revenue: 1800, orders: 1, stockOnHand: 8 }),
    ]);
    expect(a.salesByDay).toHaveLength(30);

    // Seller B only sees their own shirt.
    const b = (await sellerB.get("/api/seller/analytics?days=7").expect(200)).body.data.analytics;
    expect(b.products.map((p: { name: string }) => p.name)).toEqual(["Cotton Shirt"]);
    expect(b.products[0]).toMatchObject({ unitsSold: 1, revenue: 500, orders: 1, stockOnHand: 3 });
    expect(JSON.stringify(a)).not.toContain("Cotton Shirt");
    expect(c.shoe.id).toBeDefined();
  });

  it("only accepts 7, 30 or 90 days", async () => {
    const { sellerA } = await sales();
    await sellerA.get("/api/seller/analytics?days=5").expect(400);
  });
});

describe("admin commissions", () => {
  it("lists every commission record, with totals that ignore the filter", async () => {
    const { c, admin } = await sales();

    const body = (await admin.get("/api/admin/commissions").expect(200)).body.data;
    expect(body.totals.EARNED).toEqual({ amount: 180, count: 1 });
    expect(body.totals.PENDING).toEqual({ amount: 50, count: 1 });
    expect(body.items).toHaveLength(2);
    expect(body.items[0]).toMatchObject({ seller: { storeName: expect.any(String) }, status: expect.any(String) });
    expect(body.items.map((item: { sellerOrderNumber: string }) => item.sellerOrderNumber).sort()).toEqual(["1001-A", "1001-B"]);

    const pending = (await admin.get("/api/admin/commissions?status=PENDING").expect(200)).body.data;
    expect(pending.items.map((item: { sellerOrderNumber: string }) => item.sellerOrderNumber)).toEqual(["1001-B"]);
    expect(pending.totals.EARNED.amount).toBe(180);
    expect(c.a.seller.id).toBeDefined();
  });

  it("is for admins only, and validates the status", async () => {
    const { c, sellerA, admin } = await sales();
    await request(app).get("/api/admin/commissions").expect(401);
    await c.agent.get("/api/admin/commissions").expect(403);
    await sellerA.get("/api/admin/commissions").expect(403);
    await admin.get("/api/admin/commissions?status=NOPE").expect(400);
  });
});