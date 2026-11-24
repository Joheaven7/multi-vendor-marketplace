import request from "supertest";
import { describe, expect, it } from "vitest";
import { Notification } from "../models/Notification";
import { Order } from "../models/Order";
import { Product } from "../models/Product";
import { ProductVariant } from "../models/ProductVariant";
import { SellerOrder } from "../models/SellerOrder";
import { User } from "../models/User";
import { approveProduct, rejectProduct } from "../services/admin-product.service";
import { notify, safeNotify } from "../services/notification.service";
import { submitProduct } from "../services/product.service";
import { apply, approveSeller, reactivateSeller, rejectSeller, suspendSeller } from "../services/seller.service";
import type { SellerApplicationInput } from "../validators/seller.validator";
import { app, createAdminAgent, createSellerUser, createUser, loginAs, type Agent } from "./helpers";
import { addToCart, addressFor, payBody, payNow, readyToPay, shop } from "./shop-fixtures";

type Item = { type: string; title: string; message: string; link?: string; read: boolean };

const inbox = async (agent: Agent) => (await agent.get("/api/notifications").expect(200)).body.data as {
  items: Item[];
  unreadCount: number;
  pagination: { total: number };
};
const typesOf = async (agent: Agent) => (await inbox(agent)).items.map((item) => item.type).sort();

describe("the inbox", () => {
  it("is for signed-in people of every role", async () => {
    await request(app).get("/api/notifications").expect(401);
    await request(app).get("/api/notifications/unread-count").expect(401);
    await request(app).post("/api/notifications/read-all").expect(401);
    await request(app).patch("/api/notifications/507f1f77bcf86cd799439011/read").expect(401);

    const customer = await loginAs((await createUser()).email);
    const seller = await loginAs((await createSellerUser("ACTIVE")).user.email);
    const admin = await createAdminAgent();
    for (const agent of [customer, seller, admin]) {
      const res = await agent.get("/api/notifications").expect(200);
      expect(res.body.data).toMatchObject({ items: [], unreadCount: 0 });
    }
  });

  it("lists newest first, counts the unread ones, filters and paginates", async () => {
    const user = await createUser();
    const agent = await loginAs(user.email);
    for (const n of [1, 2, 3]) {
      await notify({ user: user._id, type: "ORDER_PLACED", title: `Order ${n}`, message: "x", dedupeKey: `test:${n}` });
    }

    const all = await inbox(agent);
    expect(all.items.map((item) => item.title)).toEqual(["Order 3", "Order 2", "Order 1"]);
    expect(all.unreadCount).toBe(3);
    expect((await agent.get("/api/notifications/unread-count").expect(200)).body.data).toEqual({ unreadCount: 3 });

    const first = (await Notification.findOne({ dedupeKey: "test:3" }))!;
    await agent.patch(`/api/notifications/${first.id}/read`).expect(200);

    const unread = (await agent.get("/api/notifications?unread=true").expect(200)).body.data;
    expect(unread.items.map((item: Item) => item.title)).toEqual(["Order 2", "Order 1"]);
    expect(unread.unreadCount).toBe(2);

    const page2 = (await agent.get("/api/notifications?limit=2&page=2").expect(200)).body.data;
    expect(page2.items).toHaveLength(1);
    expect(page2.pagination).toMatchObject({ total: 3 });

    await agent.get("/api/notifications?unread=maybe").expect(400);
    await agent.get("/api/notifications?limit=500").expect(400);
  });

  it("marks one or all as read, and never touches anybody else's", async () => {
    const mine = await createUser();
    const theirs = await createUser();
    const agent = await loginAs(mine.email);
    await notify({ user: mine._id, type: "ORDER_PLACED", title: "Mine", message: "x", dedupeKey: "m:1" });
    await notify({ user: mine._id, type: "ORDER_PLACED", title: "Mine too", message: "x", dedupeKey: "m:2" });
    await notify({ user: theirs._id, type: "ORDER_PLACED", title: "Theirs", message: "x", dedupeKey: "t:1" });
    const someoneElses = (await Notification.findOne({ dedupeKey: "t:1" }))!;
    const own = (await Notification.findOne({ dedupeKey: "m:1" }))!;

    await agent.patch(`/api/notifications/${someoneElses.id}/read`).expect(404);
    await agent.patch("/api/notifications/507f1f77bcf86cd799439011/read").expect(404);
    await agent.patch("/api/notifications/not-an-id/read").expect(400);
    expect((await Notification.findById(someoneElses.id))?.readAt).toBeUndefined();

    await agent.patch(`/api/notifications/${own.id}/read`).expect(200);
    await agent.patch(`/api/notifications/${own.id}/read`).expect(200); // twice is fine
    expect((await inbox(agent)).unreadCount).toBe(1);

    const all = await agent.post("/api/notifications/read-all").expect(200);
    expect(all.body.data.updated).toBe(1);
    expect((await inbox(agent)).unreadCount).toBe(0);
    expect((await Notification.findById(someoneElses.id))?.readAt).toBeUndefined(); // still unread for its owner
  });

  it("tells a person about an event only once, and a failed notification never throws", async () => {
    const user = await createUser();
    const input = { user: user._id, type: "ORDER_PLACED" as const, title: "Once", message: "x", dedupeKey: "same-event" };

    await notify(input);
    await notify(input);
    await Promise.all([notify(input), notify(input), notify(input)]);
    expect(await Notification.countDocuments({ user: user._id })).toBe(1);

    await expect(safeNotify({ ...input, user: "not-an-id", dedupeKey: "bad" })).resolves.toBeUndefined();
  });

  it("expires after 90 days", async () => {
    const indexes = await Notification.collection.indexes();
    const expiry = indexes.find((index) => index.key && "createdAt" in index.key && index.expireAfterSeconds);
    expect(expiry?.expireAfterSeconds).toBe(90 * 24 * 60 * 60);
  });
});

describe("orders", () => {
  it("tells the customer and each seller about a new order, and nobody else", async () => {
    const c = await readyToPay();
    await payNow(c.agent, payBody(c)).expect(201);
    const order = (await Order.findOne())!;
    const partA = (await SellerOrder.findOne({ orderNumber: "1001-A" }))!;

    const customer = await inbox(c.agent);
    expect(customer.items).toHaveLength(1);
    expect(customer.items[0]).toMatchObject({
      type: "ORDER_PLACED",
      title: "Order #1001 placed",
      link: `/dashboard/orders/${order.id}`,
      read: false,
    });
    expect(customer.unreadCount).toBe(1);

    const a = await inbox(await loginAs(c.a.user.email));
    const b = await inbox(await loginAs(c.b.user.email));
    expect(a.items).toHaveLength(1);
    expect(a.items[0]).toMatchObject({ type: "NEW_ORDER", title: "New order 1001-A", link: `/seller/orders/${partA.id}` });
    expect(b.items).toHaveLength(1);
    expect(b.items[0].title).toBe("New order 1001-B"); // a seller never hears about another seller's part
  });

  it("also tells everyone about a cash on delivery order", async () => {
    const c = await readyToPay();
    await payNow(c.agent, payBody(c, { method: "CASH_ON_DELIVERY" })).expect(201);

    expect(await typesOf(c.agent)).toEqual(["ORDER_PLACED"]);
    expect(await typesOf(await loginAs(c.a.user.email))).toEqual(["NEW_ORDER"]);
  });

  it("says nothing about a payment that failed", async () => {
    const c = await readyToPay();
    await payNow(c.agent, payBody(c, { simulate: "failed" })).expect(201);

    expect(await Notification.countDocuments()).toBe(0);
  });

  it("does not repeat itself when the same checkout request is sent again", async () => {
    const c = await readyToPay();
    const key = "repeat-key-9999";

    await payNow(c.agent, payBody(c), key).expect(201);
    await payNow(c.agent, payBody(c), key).expect(200);

    expect((await inbox(c.agent)).items).toHaveLength(1);
    expect((await inbox(await loginAs(c.a.user.email))).items).toHaveLength(1);
  });

  it("follows an order through confirmation, shipping and delivery", async () => {
    const c = await readyToPay();
    await payNow(c.agent, payBody(c, { method: "CASH_ON_DELIVERY" })).expect(201);
    const partA = (await SellerOrder.findOne({ orderNumber: "1001-A" }))!;
    const sellerA = await loginAs(c.a.user.email);
    const move = (status: string, note?: string) =>
      sellerA.patch(`/api/seller/orders/${partA.id}/status`).send(note ? { status, note } : { status }).expect(200);

    await move("CONFIRMED");
    await move("PROCESSING"); // nothing to say about this one
    await move("SHIPPED", "Handed to the courier");
    await move("DELIVERED");

    const items = (await inbox(c.agent)).items;
    expect(items.map((item) => item.type).sort()).toEqual(
      ["ORDER_CONFIRMED", "ORDER_DELIVERED", "ORDER_PLACED", "ORDER_SHIPPED"].sort(),
    );
    expect(items.find((item) => item.type === "ORDER_SHIPPED")?.message).toContain("Handed to the courier");
    expect(items.find((item) => item.type === "ORDER_DELIVERED")?.message).toContain("review");
    expect(items.every((item) => item.link?.startsWith("/dashboard/orders/"))).toBe(true);
  });

  it("does not announce the confirmation of an order that was paid by card", async () => {
    const c = await readyToPay();
    await payNow(c.agent, payBody(c)).expect(201);

    expect(await typesOf(c.agent)).toEqual(["ORDER_PLACED"]); // the system confirmed it silently
  });

  it("tells the seller when the customer cancels, and the customer when an admin does", async () => {
    const c = await readyToPay();
    await payNow(c.agent, payBody(c)).expect(201);
    const [a, b] = await SellerOrder.find().sort({ orderNumber: 1 });
    const admin = await createAdminAgent();

    await c.agent.post(`/api/seller-orders/${a.id}/cancel`).send({ reason: "Changed my mind" }).expect(200);
    const sellerA = await inbox(await loginAs(c.a.user.email));
    expect(sellerA.items.find((item) => item.type === "SELLER_ORDER_CANCELLED")).toMatchObject({
      title: "Order 1001-A was cancelled",
      message: expect.stringContaining("The customer cancelled it."),
    });
    expect(await typesOf(c.agent)).toEqual(["ORDER_PLACED"]); // the customer did it themselves: no echo

    await admin
      .patch(`/api/admin/seller-orders/${b.id}/status`)
      .send({ status: "CANCELLED", note: "Out of stock at the seller" })
      .expect(200);
    const customer = await inbox(c.agent);
    expect(customer.items.find((item) => item.type === "ORDER_CANCELLED")?.message).toContain("Out of stock at the seller");
    const sellerB = await inbox(await loginAs(c.b.user.email));
    expect(sellerB.items.some((item) => item.type === "SELLER_ORDER_CANCELLED")).toBe(true);
  });
});

describe("low stock", () => {
  it("warns the seller once when an order takes a variant below the product's threshold", async () => {
    const c = await shop();
    await ProductVariant.updateOne({ _id: c.shoeVariant._id }, { stock: 6 });
    await Product.updateOne({ _id: c.shoe._id }, { lowStockThreshold: 5 });
    const address = await addressFor(c.agent);
    const buy = async (quantity: number, total: number) => {
      await addToCart(c.agent, c.shoeVariant.id, quantity);
      await payNow(c.agent, { addressId: address.id, method: "MOCK_CARD", expectedTotal: total }).expect(201);
    };
    const sellerA = await loginAs(c.a.user.email);
    const lowStock = async () => (await inbox(sellerA)).items.filter((item) => item.type === "LOW_STOCK");

    await buy(2, 2 * 900 + 150); // 6 -> 4: crossed the threshold of 5
    expect(await lowStock()).toHaveLength(1);
    expect((await lowStock())[0]).toMatchObject({ title: "Running low", link: "/seller/inventory" });
    expect((await lowStock())[0].message).toContain("only 4 left");

    await buy(1, 900 + 150); // 4 -> 3: already low, nothing new to say
    expect(await lowStock()).toHaveLength(1);

    // Restocked and crossing again on the same day: still just one alert per day.
    await ProductVariant.updateOne({ _id: c.shoeVariant._id }, { stock: 8 });
    await buy(4, 4 * 900 + 150);
    expect(await lowStock()).toHaveLength(1);

    // The other seller and the customer hear nothing about it.
    expect((await inbox(await loginAs(c.b.user.email))).items).toEqual([]);
    expect((await typesOf(c.agent)).includes("LOW_STOCK")).toBe(false);
  });
});

describe("sellers and products", () => {
  const application = {
    storeName: "Jimma Coffee House",
    description: "Coffee and spices",
    businessName: "Jimma Coffee PLC",
    phone: "0911555666",
    tinNumber: "0012345678",
    address: { region: "Oromia", city: "Jimma", subcity: "Hirmata", details: "Main road" },
  } as SellerApplicationInput;

  it("tells the admins about an application, and the applicant about every decision", async () => {
    const admin = await createAdminAgent();
    const adminUser = (await User.findOne({ role: "ADMIN" }))!;
    const applicant = await createUser();

    const seller = await apply({ id: applicant.id, role: "CUSTOMER" }, application);
    const waiting = await inbox(admin);
    expect(waiting.items).toHaveLength(1);
    expect(waiting.items[0]).toMatchObject({
      type: "SELLER_APPLICATION",
      message: "Jimma Coffee House wants to sell on the marketplace.",
      link: "/admin/sellers",
    });

    const owner = await loginAs(applicant.email);
    await approveSeller(seller.id, adminUser.id);
    expect((await inbox(owner)).items.map((item) => item.type)).toEqual(["SELLER_APPROVED"]);

    await suspendSeller(seller.id, adminUser.id, "Complaints about fake products");
    await reactivateSeller(seller.id, adminUser.id);
    const types = (await inbox(owner)).items.map((item) => item.type).sort();
    expect(types).toEqual(["SELLER_APPROVED", "SELLER_REACTIVATED", "SELLER_SUSPENDED"].sort());
    expect((await inbox(owner)).items.find((item) => item.type === "SELLER_SUSPENDED")?.message).toContain("fake products");
  });

  it("tells the applicant why an application was rejected", async () => {
    const adminUser = (await createAdminAgent(), (await User.findOne({ role: "ADMIN" }))!);
    const pending = await createSellerUser("PENDING");

    await rejectSeller(pending.seller.id, adminUser.id, "The documents are unclear");

    const items = (await inbox(await loginAs(pending.user.email))).items;
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ type: "SELLER_REJECTED", link: "/become-seller" });
    expect(items[0].message).toContain("The documents are unclear");
  });

  it("tells the admins about a submitted product, and the seller about the decision", async () => {
    const c = await shop();
    const admin = await createAdminAgent();
    const adminUser = (await User.findOne({ role: "ADMIN" }))!;
    const sellerA = await loginAs(c.a.user.email);

    await Product.updateOne({ _id: c.shoe._id }, { status: "DRAFT" });
    await submitProduct(c.a.seller.id, c.shoe.id);
    expect(await typesOf(admin)).toEqual(["PRODUCT_SUBMITTED"]);
    expect((await inbox(admin)).items[0].message).toContain("Leather Shoe");

    await approveProduct(c.shoe.id, adminUser.id);
    expect(await typesOf(sellerA)).toEqual(["PRODUCT_APPROVED"]);

    await Product.updateOne({ _id: c.shirt._id }, { status: "DRAFT" });
    await submitProduct(c.b.seller.id, c.shirt.id);
    await rejectProduct(c.shirt.id, adminUser.id, "The photos are blurry");
    const rejected = (await inbox(await loginAs(c.b.user.email))).items;
    expect(rejected[0]).toMatchObject({ type: "PRODUCT_REJECTED", link: `/seller/products/${c.shirt.id}/edit` });
    expect(rejected[0].message).toContain("The photos are blurry");
  });
});