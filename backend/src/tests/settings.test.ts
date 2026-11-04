import request from "supertest";
import { describe, expect, it } from "vitest";
import { Settings } from "../models/Settings";
import { app, createAdminAgent, createSellerUser, createUser, loginAs } from "./helpers";
import { addToCart, shop } from "./shop-fixtures";

describe("access", () => {
  it("is for admins only", async () => {
    await request(app).get("/api/admin/settings").expect(401);
    await request(app).put("/api/admin/settings").send({}).expect(401);

    const customer = await loginAs((await createUser()).email);
    await customer.get("/api/admin/settings").expect(403);
    await customer.put("/api/admin/settings").send({ deliveryFee: 100, commissionRatePercent: 5 }).expect(403);

    const seller = await loginAs((await createSellerUser("ACTIVE")).user.email);
    await seller.get("/api/admin/settings").expect(403);
  });
});

describe("GET /api/admin/settings", () => {
  it("returns the defaults the first time, and stores them", async () => {
    const admin = await createAdminAgent();

    const res = await admin.get("/api/admin/settings").expect(200);
    expect(res.body.data.settings).toEqual({ deliveryFee: 150, commissionRatePercent: 10 });
    expect(await Settings.countDocuments()).toBe(1);

    await admin.get("/api/admin/settings").expect(200);
    expect(await Settings.countDocuments()).toBe(1);
  });
});

describe("PUT /api/admin/settings", () => {
  it("updates the settings, and the cart uses the new delivery fee", async () => {
    const c = await shop();
    await addToCart(c.agent, c.shoeVariant.id);
    const admin = await createAdminAgent();

    const res = await admin
      .put("/api/admin/settings")
      .send({ deliveryFee: 200, commissionRatePercent: 12.5 })
      .expect(200);
    expect(res.body.data.settings).toEqual({ deliveryFee: 200, commissionRatePercent: 12.5 });

    const cart = (await c.agent.get("/api/cart").expect(200)).body.data.cart;
    expect(cart).toMatchObject({ deliveryFeePerSeller: 200, deliveryTotal: 200, total: 1100 });
  });

  it("rejects invalid values", async () => {
    const admin = await createAdminAgent();
    const put = (payload: Record<string, unknown>) => admin.put("/api/admin/settings").send(payload);

    await put({ deliveryFee: -1, commissionRatePercent: 10 }).expect(400);
    await put({ deliveryFee: 150.5, commissionRatePercent: 10 }).expect(400);
    await put({ deliveryFee: 150, commissionRatePercent: 51 }).expect(400);
    await put({ deliveryFee: 150, commissionRatePercent: -1 }).expect(400);
    await put({ deliveryFee: 150 }).expect(400);
    await put({}).expect(400);
  });
});