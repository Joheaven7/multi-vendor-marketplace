import { Types } from "mongoose";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { MAX_WISHLIST_ITEMS } from "../constants/wishlist";
import { Category } from "../models/Category";
import { Product } from "../models/Product";
import { Wishlist } from "../models/Wishlist";
import { app, createAdminAgent, createUser, loginAs } from "./helpers";
import { shop } from "./shop-fixtures";

const save = (agent: Awaited<ReturnType<typeof loginAs>>, productId: string) => agent.put(`/api/wishlist/${productId}`);
const unsave = (agent: Awaited<ReturnType<typeof loginAs>>, productId: string) =>
  agent.delete(`/api/wishlist/${productId}`);
const idsOf = async (agent: Awaited<ReturnType<typeof loginAs>>) =>
  (await agent.get("/api/wishlist/ids").expect(200)).body.data.productIds as string[];

describe("access", () => {
  it("is for signed-in customers and sellers only", async () => {
    const unknown = "507f1f77bcf86cd799439011";
    await request(app).get("/api/wishlist").expect(401);
    await request(app).get("/api/wishlist/ids").expect(401);
    await request(app).put(`/api/wishlist/${unknown}`).expect(401);
    await request(app).delete(`/api/wishlist/${unknown}`).expect(401);

    const admin = await createAdminAgent();
    await admin.get("/api/wishlist").expect(403);
    await admin.put(`/api/wishlist/${unknown}`).expect(403);
  });
});

describe("saving and removing", () => {
  it("saves products, newest first, and shows them as product cards", async () => {
    const c = await shop();

    const first = await save(c.agent, c.shoe.id).expect(200);
    expect(first.body.data).toEqual({ saved: true, count: 1 });
    await save(c.agent, c.shirt.id).expect(200);

    expect(await idsOf(c.agent)).toEqual([c.shirt.id, c.shoe.id]);

    const list = (await c.agent.get("/api/wishlist").expect(200)).body.data;
    expect(list.items.map((item: { productId: string }) => item.productId)).toEqual([c.shirt.id, c.shoe.id]);
    expect(list.items[1]).toMatchObject({
      available: true,
      product: { id: c.shoe.id, name: "Leather Shoe", minFinalPrice: 900, inStock: true },
    });
    expect(list.pagination).toMatchObject({ total: 2, page: 1 });
  });

  it("does nothing the second time, and removing is always fine", async () => {
    const c = await shop();

    await save(c.agent, c.shoe.id).expect(200);
    const again = await save(c.agent, c.shoe.id).expect(200);
    expect(again.body.data.count).toBe(1);
    expect(await idsOf(c.agent)).toEqual([c.shoe.id]);

    expect((await unsave(c.agent, c.shoe.id).expect(200)).body.data).toEqual({ saved: false, count: 0 });
    await unsave(c.agent, c.shoe.id).expect(200); // already gone
    await unsave(c.agent, c.shirt.id).expect(200); // never saved
    expect(await idsOf(c.agent)).toEqual([]);
  });

  it("saves a product only once when several requests arrive at the same moment", async () => {
    const c = await shop();

    await Promise.all(Array.from({ length: 6 }, () => save(c.agent, c.shoe.id)));

    expect(await idsOf(c.agent)).toEqual([c.shoe.id]);
    expect((await Wishlist.findOne())?.items).toHaveLength(1);
  });

  it("lets a seller save other stores' products", async () => {
    const c = await shop();
    const seller = await loginAs(c.a.user.email);

    await save(seller, c.shirt.id).expect(200);
    expect(await idsOf(seller)).toEqual([c.shirt.id]);
  });

  it("paginates", async () => {
    const c = await shop();
    await save(c.agent, c.shoe.id).expect(200);
    await save(c.agent, c.shirt.id).expect(200);

    const page2 = (await c.agent.get("/api/wishlist?limit=1&page=2").expect(200)).body.data;
    expect(page2.items.map((item: { productId: string }) => item.productId)).toEqual([c.shoe.id]);
    expect(page2.pagination).toMatchObject({ page: 2, limit: 1, total: 2, totalPages: 2 });

    await c.agent.get("/api/wishlist?limit=500").expect(400);
  });
});

describe("what can be saved", () => {
  it("only accepts products a customer could see in the shop", async () => {
    const c = await shop();

    for (const change of [{ status: "HIDDEN" }, { status: "DRAFT" }, { deletedAt: new Date() }, { isSellerActive: false }]) {
      await Product.updateOne({ _id: c.shoe._id }, change);
      await save(c.agent, c.shoe.id).expect(404);
      await Product.updateOne({ _id: c.shoe._id }, { status: "PUBLISHED", deletedAt: null, isSellerActive: true });
    }

    await Category.updateOne({ _id: c.shoeCategory._id }, { isActive: false });
    await save(c.agent, c.shoe.id).expect(404);

    await save(c.agent, "507f1f77bcf86cd799439011").expect(404);
    await save(c.agent, "not-an-id").expect(400);
    expect(await idsOf(c.agent)).toEqual([]);
  });

  it("keeps a saved product in the list, marked unavailable, when it is hidden later", async () => {
    const c = await shop();
    await save(c.agent, c.shoe.id).expect(200);
    await save(c.agent, c.shirt.id).expect(200);

    await Product.updateOne({ _id: c.shoe._id }, { status: "HIDDEN" });

    const list = (await c.agent.get("/api/wishlist").expect(200)).body.data;
    expect(list.items).toHaveLength(2);
    expect(list.items[0]).toMatchObject({ productId: c.shirt.id, available: true });
    // Nothing is revealed about a product that is no longer available.
    expect(list.items[1]).toEqual({ productId: c.shoe.id, addedAt: expect.any(String), available: false, product: null });
    expect(JSON.stringify(list)).not.toContain("Leather Shoe");

    expect(await idsOf(c.agent)).toContain(c.shoe.id); // still removable
    await unsave(c.agent, c.shoe.id).expect(200);
    expect(await idsOf(c.agent)).toEqual([c.shirt.id]);
  });
});

describe("the limit", () => {
  it("refuses a new product when the wishlist is full, but still accepts one already on it", async () => {
    const c = await shop();
    const filler = Array.from({ length: MAX_WISHLIST_ITEMS - 1 }, () => ({
      product: new Types.ObjectId(),
      addedAt: new Date(),
    }));
    await Wishlist.create({
      user: c.customer._id,
      items: [...filler, { product: c.shoe._id, addedAt: new Date() }],
    });

    await save(c.agent, c.shoe.id).expect(200); // already on it: fine, even when full

    const full = await save(c.agent, c.shirt.id).expect(409);
    expect(full.body.error.code).toBe("WISHLIST_FULL");
    expect((await Wishlist.findOne())?.items).toHaveLength(MAX_WISHLIST_ITEMS);

    await unsave(c.agent, c.shoe.id).expect(200);
    await save(c.agent, c.shirt.id).expect(200); // room again
  });
});

describe("privacy", () => {
  it("keeps every person's wishlist separate", async () => {
    const c = await shop();
    const other = await loginAs((await createUser()).email);

    await save(c.agent, c.shoe.id).expect(200);

    expect(await idsOf(other)).toEqual([]);
    expect((await other.get("/api/wishlist").expect(200)).body.data.items).toEqual([]);

    await save(other, c.shirt.id).expect(200);
    expect(await idsOf(c.agent)).toEqual([c.shoe.id]);

    await unsave(other, c.shoe.id).expect(200); // removing someone else's save changes nothing for them
    expect(await idsOf(c.agent)).toEqual([c.shoe.id]);
  });
});