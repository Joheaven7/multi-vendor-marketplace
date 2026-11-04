import request from "supertest";
import { Types } from "mongoose";
import { describe, expect, it } from "vitest";
import { Cart } from "../models/Cart";
import { Category } from "../models/Category";
import { Product } from "../models/Product";
import { ProductVariant } from "../models/ProductVariant";
import { Settings } from "../models/Settings";
import { app, createAdminAgent, createSellerUser, createUser, loginAs, type Agent } from "./helpers";
import { addProduct, makeCategory } from "./public-fixtures";

/** Two sellers, a shoe (1,000 ETB, 10% off, stock 10) and a shirt (500 ETB, stock 4), and a signed-in customer. */
async function shop() {
  const shoeCategory = await makeCategory("Shoes");
  const shirtCategory = await makeCategory("Shirts");
  const a = await createSellerUser("ACTIVE");
  const b = await createSellerUser("ACTIVE");

  const shoe = await addProduct(a.seller._id, shoeCategory._id, {
    name: "Leather Shoe",
    price: 1000,
    discountPercent: 10,
    stock: 10,
  });
  const shirt = await addProduct(b.seller._id, shirtCategory._id, { name: "Cotton Shirt", price: 500, stock: 4 });

  const shoeVariant = (await ProductVariant.findOne({ product: shoe._id }))!;
  const shirtVariant = (await ProductVariant.findOne({ product: shirt._id }))!;

  const customer = await createUser();
  const agent = await loginAs(customer.email);

  return { shoeCategory, shirtCategory, a, b, shoe, shirt, shoeVariant, shirtVariant, customer, agent };
}

type Shop = Awaited<ReturnType<typeof shop>>;

const add = (agent: Agent, variantId: string, quantity = 1) =>
  agent.post("/api/cart/items").send({ variantId, quantity });

const cartOf = async (agent: Agent) => (await agent.get("/api/cart").expect(200)).body.data.cart;

type Line = { variantId: string; productName: string; issues: { code: string; availableQuantity?: number; previousPrice?: number }[]; maxQuantity: number; unitFinalPrice: number };

const linesOf = (cart: { groups: { lines: Line[] }[] }) => cart.groups.flatMap((group) => group.lines);

describe("access", () => {
  it("needs a signed-in customer or seller", async () => {
    await request(app).get("/api/cart").expect(401);

    const admin = await createAdminAgent();
    await admin.get("/api/cart").expect(403);
    await admin.post("/api/cart/items").send({ variantId: "507f1f77bcf86cd799439011", quantity: 1 }).expect(403);
  });
});

describe("totals", () => {
  it("is empty for a new customer", async () => {
    const { agent } = await shop();

    expect(await cartOf(agent)).toEqual({
      groups: [],
      itemCount: 0,
      subtotal: 0,
      deliveryTotal: 0,
      total: 0,
      deliveryFeePerSeller: 150,
      canCheckout: false,
      hasIssues: false,
    });
  });

  it("groups by seller, applies discounts and charges one delivery fee per seller", async () => {
    const c = await shop();
    await add(c.agent, c.shoeVariant.id, 2).expect(200);
    await add(c.agent, c.shirtVariant.id, 1).expect(200);

    const cart = await cartOf(c.agent);

    expect(cart).toMatchObject({
      itemCount: 3,
      subtotal: 2300, // 2 x 900 + 500
      deliveryTotal: 300,
      total: 2600,
      canCheckout: true,
      hasIssues: false,
    });
    expect(cart.groups).toHaveLength(2);
    expect(cart.groups[0]).toMatchObject({
      seller: { storeName: c.a.seller.storeName },
      subtotal: 1800,
      deliveryFee: 150,
      total: 1950,
    });
    expect(cart.groups[1]).toMatchObject({ subtotal: 500, deliveryFee: 150, total: 650 });
    expect(cart.groups[0].lines[0]).toMatchObject({ unitPrice: 1000, unitFinalPrice: 900, quantity: 2, lineTotal: 1800 });
  });

  it("uses the delivery fee from the settings", async () => {
    const c = await shop();
    await Settings.create({ key: "marketplace", deliveryFee: 200, commissionRatePercent: 10 });
    await add(c.agent, c.shoeVariant.id).expect(200);

    const cart = await cartOf(c.agent);
    expect(cart).toMatchObject({ deliveryFeePerSeller: 200, deliveryTotal: 200, total: 1100 });
  });
});

describe("adding", () => {
  it("adds to an existing line instead of creating a second one", async () => {
    const c = await shop();
    await add(c.agent, c.shoeVariant.id, 1).expect(200);
    await add(c.agent, c.shoeVariant.id, 2).expect(200);

    const cart = await Cart.findOne({ user: c.customer._id });
    expect(cart?.items).toHaveLength(1);
    expect(cart?.items[0].quantity).toBe(3);
  });

  it("never exceeds the stock", async () => {
    const c = await shop(); // the shirt has 4 in stock

    const tooMany = await add(c.agent, c.shirtVariant.id, 5).expect(409);
    expect(tooMany.body.error).toMatchObject({ code: "QUANTITY_LIMIT", details: { available: 4 } });

    await add(c.agent, c.shirtVariant.id, 3).expect(200);
    const res = await add(c.agent, c.shirtVariant.id, 2).expect(409);
    expect(res.body.error.message).toContain("already have 3");
  });

  it("caps one line at 10 even when there is more stock", async () => {
    const c = await shop();
    const big = await addProduct(c.a.seller._id, c.shoeCategory._id, { name: "Plentiful Item", stock: 50 });
    const bigVariant = (await ProductVariant.findOne({ product: big._id }))!;

    await add(c.agent, bigVariant.id, 11).expect(400);
    await add(c.agent, bigVariant.id, 10).expect(200);
    await add(c.agent, bigVariant.id, 1).expect(409);
  });

  it("is atomic: simultaneous adds do not lose quantity", async () => {
    const c = await shop();

    const results = await Promise.all(Array.from({ length: 5 }, () => add(c.agent, c.shoeVariant.id, 1)));
    for (const result of results) expect(result.status).toBe(200);

    const cart = await Cart.findOne({ user: c.customer._id });
    expect(cart?.items).toHaveLength(1);
    expect(cart?.items[0].quantity).toBe(5);
  });

  it("refuses items that are out of stock or not for sale", async () => {
    const c = await shop();
    await ProductVariant.updateOne({ _id: c.shirtVariant._id }, { stock: 0 });
    const res = await add(c.agent, c.shirtVariant.id).expect(409);
    expect(res.body.error.code).toBe("OUT_OF_STOCK");

    await Product.updateOne({ _id: c.shoe._id }, { status: "HIDDEN" });
    await add(c.agent, c.shoeVariant.id).expect(404);
    await add(c.agent, "507f1f77bcf86cd799439011").expect(404);
  });

  it("stops a seller from buying their own products", async () => {
    const c = await shop();
    const seller = await loginAs(c.a.user.email);

    const own = await add(seller, c.shoeVariant.id).expect(400);
    expect(own.body.error.code).toBe("OWN_PRODUCT");
    await add(seller, c.shirtVariant.id).expect(200); // another seller's product is fine
  });

  it("limits the number of different items", async () => {
    const c = await shop();
    const fakeItems = Array.from({ length: 30 }, () => ({
      variant: new Types.ObjectId(),
      quantity: 1,
      priceWhenAdded: 100,
    }));
    await Cart.create({ user: c.customer._id, items: fakeItems });

    const res = await add(c.agent, c.shoeVariant.id).expect(409);
    expect(res.body.error.code).toBe("CART_FULL");
  });

  it("validates the request", async () => {
    const c = await shop();

    await c.agent.post("/api/cart/items").send({ variantId: "nope", quantity: 1 }).expect(400);
    await add(c.agent, c.shoeVariant.id, 0).expect(400);
    await add(c.agent, c.shoeVariant.id, 1.5).expect(400);
  });
});

describe("changing and removing", () => {
  it("updates a quantity and recalculates", async () => {
    const c = await shop();
    await add(c.agent, c.shoeVariant.id).expect(200);

    const res = await c.agent.patch(`/api/cart/items/${c.shoeVariant.id}`).send({ quantity: 4 }).expect(200);
    expect(res.body.data.cart).toMatchObject({ itemCount: 4, subtotal: 3600, total: 3750 });

    await c.agent.patch(`/api/cart/items/${c.shoeVariant.id}`).send({ quantity: 0 }).expect(400);
    await c.agent.patch(`/api/cart/items/${c.shirtVariant.id}`).send({ quantity: 6 }).expect(409);
    await c.agent.patch(`/api/cart/items/${c.shirtVariant.id}`).send({ quantity: 2 }).expect(404); // not in the cart
  });

  it("removes one item and clears the cart", async () => {
    const c = await shop();
    await add(c.agent, c.shoeVariant.id).expect(200);
    await add(c.agent, c.shirtVariant.id).expect(200);

    const removed = await c.agent.delete(`/api/cart/items/${c.shoeVariant.id}`).expect(200);
    expect(removed.body.data.cart.itemCount).toBe(1);
    await c.agent.delete(`/api/cart/items/${c.shoeVariant.id}`).expect(404);

    const cleared = await c.agent.delete("/api/cart").expect(200);
    expect(cleared.body.data.cart).toMatchObject({ itemCount: 0, total: 0, canCheckout: false });
  });
});

describe("problems the cart reports", () => {
  const unavailable: [string, (c: Shop) => Promise<unknown>][] = [
    ["the product is hidden", (c) => Product.updateOne({ _id: c.shoe._id }, { status: "HIDDEN" })],
    ["the product is deleted", (c) => Product.updateOne({ _id: c.shoe._id }, { deletedAt: new Date() })],
    ["the seller is suspended", (c) => Product.updateOne({ _id: c.shoe._id }, { isSellerActive: false })],
    ["the variant is removed", (c) => ProductVariant.updateOne({ _id: c.shoeVariant._id }, { isActive: false })],
    ["the category is switched off", (c) => Category.updateOne({ _id: c.shoeCategory._id }, { isActive: false })],
  ];

  it.each(unavailable)("marks an item unavailable and leaves it out of the totals when %s", async (_label, change) => {
    const c = await shop();
    await add(c.agent, c.shoeVariant.id, 2).expect(200);
    await add(c.agent, c.shirtVariant.id, 1).expect(200);

    await change(c);

    const cart = await cartOf(c.agent);
    const shoe = linesOf(cart).find((line) => line.variantId === c.shoeVariant.id);

    expect(shoe?.issues.map((issue) => issue.code)).toEqual(["UNAVAILABLE"]);
    expect(shoe?.maxQuantity).toBe(0);
    expect(cart).toMatchObject({ subtotal: 500, deliveryTotal: 150, total: 650, canCheckout: false, hasIssues: true });
  });

  it("reports stock that dropped below the quantity in the cart", async () => {
    const c = await shop();
    await add(c.agent, c.shirtVariant.id, 4).expect(200);

    await ProductVariant.updateOne({ _id: c.shirtVariant._id }, { stock: 2 });
    let cart = await cartOf(c.agent);
    let line = linesOf(cart)[0];
    expect(line.issues).toMatchObject([{ code: "INSUFFICIENT_STOCK", availableQuantity: 2 }]);
    expect(line.maxQuantity).toBe(2);
    expect(cart.canCheckout).toBe(false);

    await ProductVariant.updateOne({ _id: c.shirtVariant._id }, { stock: 0 });
    cart = await cartOf(c.agent);
    line = linesOf(cart)[0];
    expect(line.issues.map((issue) => issue.code)).toEqual(["OUT_OF_STOCK"]);
  });

  it("shows a price change without blocking checkout, until it is acknowledged", async () => {
    const c = await shop();
    await add(c.agent, c.shoeVariant.id, 1).expect(200); // added at 900

    await Product.updateOne({ _id: c.shoe._id }, { discountPercent: 20 }); // now 800

    let cart = await cartOf(c.agent);
    const line = linesOf(cart)[0];
    expect(line).toMatchObject({ unitFinalPrice: 800 });
    expect(line.issues).toMatchObject([{ code: "PRICE_CHANGED", previousPrice: 900 }]);
    expect(cart).toMatchObject({ subtotal: 800, canCheckout: true, hasIssues: true });

    const acknowledged = await c.agent.post("/api/cart/acknowledge-prices").expect(200);
    cart = acknowledged.body.data.cart;
    expect(linesOf(cart)[0].issues).toEqual([]);
    expect(cart.hasIssues).toBe(false);
  });
});

describe("isolation", () => {
  it("keeps every customer's cart private", async () => {
    const c = await shop();
    await add(c.agent, c.shoeVariant.id, 2).expect(200);

    const other = await createUser();
    const otherAgent = await loginAs(other.email);

    expect((await cartOf(otherAgent)).itemCount).toBe(0);
    await otherAgent.patch(`/api/cart/items/${c.shoeVariant.id}`).send({ quantity: 1 }).expect(404);
    await otherAgent.delete(`/api/cart/items/${c.shoeVariant.id}`).expect(404);

    const untouched = await Cart.findOne({ user: c.customer._id });
    expect(untouched?.items[0].quantity).toBe(2);
  });
});