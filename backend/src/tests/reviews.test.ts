import request from "supertest";
import { describe, expect, it } from "vitest";
import { Product } from "../models/Product";
import { Review } from "../models/Review";
import { Seller } from "../models/Seller";
import { SellerOrder } from "../models/SellerOrder";
import { transitionSellerOrder } from "../services/orders/order.service";
import { displayName } from "../utils/display-name";
import { app, createAdminAgent, createUser, loginAs, type Agent } from "./helpers";
import { addToCart, addressFor, payBody, payNow, readyToPay, type Ready } from "./shop-fixtures";

const good = { rating: 5, title: "Great shoes", comment: "Very comfortable and well made." };

async function deliver(part: { id: string; seller: { toString(): string } }) {
  for (const to of ["PROCESSING", "SHIPPED", "DELIVERED"] as const) {
    await transitionSellerOrder({
      sellerOrderId: part.id,
      to,
      actor: "SELLER",
      scope: { sellerId: part.seller.toString() },
    });
  }
}

/**
 * The customer bought 2 shoes (seller A) and 1 shirt (seller B). Seller A delivered the shoes;
 * seller B has only confirmed the shirt. So the customer may review the shoe, not the shirt.
 */
async function purchased() {
  const c = await readyToPay();
  await payNow(c.agent, payBody(c)).expect(201);
  await deliver((await SellerOrder.findOne({ orderNumber: "1001-A" }))!);

  return {
    c,
    sellerA: await loginAs(c.a.user.email),
    sellerB: await loginAs(c.b.user.email),
    admin: await createAdminAgent(),
  };
}

/** Another customer buys one shoe from the same shop and receives it. */
async function anotherBuyer(c: Ready) {
  const user = await createUser();
  const agent = await loginAs(user.email);
  await addToCart(agent, c.shoeVariant.id, 1);
  const address = await addressFor(agent);
  await payNow(agent, { addressId: address.id, method: "MOCK_CARD", expectedTotal: 1050 }).expect(201);

  await deliver((await SellerOrder.findOne({ user: user._id, seller: c.a.seller._id }))!);
  return { user, agent };
}

const review = (agent: Agent, productId: string, body: Record<string, unknown>) =>
  agent.post(`/api/products/${productId}/reviews`).send(body);

const ratingOf = async (productId: string) => {
  const product = (await Product.findById(productId))!;
  return { average: product.ratingAverage, count: product.ratingCount };
};

describe("who can review", () => {
  it("needs a signed-in customer or seller", async () => {
    const { c } = await purchased();
    const url = `/api/products/${c.shoe.id}/reviews`;

    await request(app).get(`${url}/me`).expect(401);
    await request(app).post(url).send(good).expect(401);
    await request(app).put("/api/reviews/507f1f77bcf86cd799439011").send(good).expect(401);
    await request(app).delete("/api/reviews/507f1f77bcf86cd799439011").expect(401);

    const admin = await createAdminAgent();
    await admin.get(`${url}/me`).expect(403);
    await admin.post(url).send(good).expect(403);
  });

  it("says who may review: only someone who received the product", async () => {
    const { c } = await purchased();

    const shoe = await c.agent.get(`/api/products/${c.shoe.id}/reviews/me`).expect(200);
    expect(shoe.body.data).toEqual({ canReview: true, review: null });

    // The shirt was bought, but not delivered yet.
    const shirt = await c.agent.get(`/api/products/${c.shirt.id}/reviews/me`).expect(200);
    expect(shirt.body.data).toEqual({ canReview: false, reason: "NOT_PURCHASED", review: null });

    const stranger = await loginAs((await createUser()).email);
    const strangerShoe = await stranger.get(`/api/products/${c.shoe.id}/reviews/me`).expect(200);
    expect(strangerShoe.body.data.canReview).toBe(false);

    await c.agent.get("/api/products/507f1f77bcf86cd799439011/reviews/me").expect(404);
    await c.agent.get("/api/products/not-an-id/reviews/me").expect(400);
  });

  it("refuses a review of something not received (403), however it is asked", async () => {
    const { c } = await purchased();
    const stranger = await loginAs((await createUser()).email);

    const notDelivered = await review(c.agent, c.shirt.id, good).expect(403);
    expect(notDelivered.body.error.code).toBe("NOT_PURCHASED");
    await review(stranger, c.shoe.id, good).expect(403);

    expect(await Review.countDocuments()).toBe(0);
    expect(await ratingOf(c.shirt.id)).toEqual({ average: 0, count: 0 });
  });
});

describe("writing a review", () => {
  it("creates it, shows the author as first name and initial, and updates the product's rating", async () => {
    const { c } = await purchased();

    const res = await review(c.agent, c.shoe.id, good).expect(201);

    expect(res.body.data.review).toMatchObject({
      rating: 5,
      title: "Great shoes",
      comment: "Very comfortable and well made.",
      reviewerName: displayName(c.customer.name),
      verified: true,
      hidden: false,
    });
    expect(await ratingOf(c.shoe.id)).toEqual({ average: 5, count: 1 });

    const mine = await c.agent.get(`/api/products/${c.shoe.id}/reviews/me`).expect(200);
    expect(mine.body.data).toMatchObject({ canReview: false, review: { rating: 5 } });
  });

  it("allows only one review per product, even for two simultaneous requests", async () => {
    const { c } = await purchased();

    const results = await Promise.all([review(c.agent, c.shoe.id, good), review(c.agent, c.shoe.id, good)]);

    expect(results.map((result) => result.status).sort()).toEqual([201, 409]);
    expect(results.find((result) => result.status === 409)?.body.error.code).toBe("ALREADY_REVIEWED");
    expect(await Review.countDocuments()).toBe(1);
    expect(await ratingOf(c.shoe.id)).toEqual({ average: 5, count: 1 });
  });

  it("validates the rating and the texts", async () => {
    const { c } = await purchased();

    for (const rating of [0, 6, 2.5, -1, "5", null]) {
      await review(c.agent, c.shoe.id, { ...good, rating }).expect(400);
    }
    await review(c.agent, c.shoe.id, { comment: "No rating" }).expect(400);
    await review(c.agent, c.shoe.id, { ...good, title: "x".repeat(101) }).expect(400);
    await review(c.agent, c.shoe.id, { ...good, comment: "x".repeat(1001) }).expect(400);
    expect(await Review.countDocuments()).toBe(0);

    // A rating alone is enough, and blank texts are simply left out.
    const res = await review(c.agent, c.shoe.id, { rating: 4, title: "  ", comment: "" }).expect(201);
    expect(res.body.data.review.title).toBeUndefined();
    expect(res.body.data.review.comment).toBeUndefined();
  });

  it("takes the person, the seller and the visibility from the server, never from the request", async () => {
    const { c } = await purchased();
    const other = await createUser();

    await review(c.agent, c.shoe.id, {
      ...good,
      user: other.id,
      seller: c.b.seller.id,
      isHidden: true,
      reply: { text: "Fake reply" },
      reviewerName: "Someone Else",
    }).expect(201);

    const saved = (await Review.findOne())!;
    expect(saved.user.toString()).toBe(c.customer.id);
    expect(saved.seller.toString()).toBe(c.a.seller.id);
    expect(saved.isHidden).toBe(false);
    expect(saved.reply).toBeUndefined();
    expect(saved.reviewerName).toBe(displayName(c.customer.name));
  });

  it("keeps the text exactly as written: it is plain text, never HTML", async () => {
    const { c } = await purchased();
    const text = "<script>alert('x')</script> & <b>bold</b>";

    const res = await review(c.agent, c.shoe.id, { rating: 3, comment: text }).expect(201);
    expect(res.body.data.review.comment).toBe(text);
  });
});

describe("the product's rating", () => {
  it("is always recalculated from the visible reviews", async () => {
    const { c, admin } = await purchased();
    const second = await anotherBuyer(c);
    const third = await anotherBuyer(c);

    const first = (await review(c.agent, c.shoe.id, { rating: 5 }).expect(201)).body.data.review;
    const middle = (await review(second.agent, c.shoe.id, { rating: 4 }).expect(201)).body.data.review;
    await review(third.agent, c.shoe.id, { rating: 4 }).expect(201);
    expect(await ratingOf(c.shoe.id)).toEqual({ average: 4.3, count: 3 }); // 13 / 3, to one decimal

    // Editing changes it.
    await c.agent.put(`/api/reviews/${first.id}`).send({ rating: 2 }).expect(200);
    expect(await ratingOf(c.shoe.id)).toEqual({ average: 3.3, count: 3 }); // 10 / 3

    // An admin hiding a review takes it out of the average, and showing it puts it back.
    await admin
      .patch(`/api/admin/reviews/${middle.id}/visibility`)
      .send({ hidden: true, reason: "Contains personal details" })
      .expect(200);
    expect(await ratingOf(c.shoe.id)).toEqual({ average: 3, count: 2 }); // 6 / 2

    await admin.patch(`/api/admin/reviews/${middle.id}/visibility`).send({ hidden: false }).expect(200);
    expect(await ratingOf(c.shoe.id)).toEqual({ average: 3.3, count: 3 });

    // Deleting changes it, and with no reviews left it is back to nothing.
    await second.agent.delete(`/api/reviews/${middle.id}`).expect(200);
    expect(await ratingOf(c.shoe.id)).toEqual({ average: 3, count: 2 }); // 6 / 2
    await c.agent.delete(`/api/reviews/${first.id}`).expect(200);
    await third.agent.delete(`/api/reviews/${(await Review.findOne())!.id}`).expect(200);
    expect(await ratingOf(c.shoe.id)).toEqual({ average: 0, count: 0 });
  });
});

describe("editing and deleting", () => {
  it("lets only the author do it (404 for anyone else)", async () => {
    const { c, sellerA } = await purchased();
    const id = (await review(c.agent, c.shoe.id, good).expect(201)).body.data.review.id;
    const stranger = await loginAs((await createUser()).email);

    await stranger.put(`/api/reviews/${id}`).send({ rating: 1 }).expect(404);
    await stranger.delete(`/api/reviews/${id}`).expect(404);
    await sellerA.put(`/api/reviews/${id}`).send({ rating: 1 }).expect(404); // the seller cannot rewrite it either
    await c.agent.put("/api/reviews/507f1f77bcf86cd799439011").send(good).expect(404);
    await c.agent.put("/api/reviews/not-an-id").send(good).expect(400);

    expect((await Review.findById(id))?.rating).toBe(5);
  });

  it("marks an edited review, and validates the new values", async () => {
    const { c } = await purchased();
    const id = (await review(c.agent, c.shoe.id, good).expect(201)).body.data.review.id;

    const res = await c.agent.put(`/api/reviews/${id}`).send({ rating: 4, comment: "Changed my mind a little." }).expect(200);
    expect(res.body.data.review).toMatchObject({ rating: 4, comment: "Changed my mind a little." });
    expect(res.body.data.review.title).toBeUndefined();
    expect(res.body.data.review.editedAt).toEqual(expect.any(String));

    await c.agent.put(`/api/reviews/${id}`).send({ rating: 9 }).expect(400);
  });

  it("does not let the author edit a hidden review, but lets them delete it", async () => {
    const { c, admin } = await purchased();
    const id = (await review(c.agent, c.shoe.id, good).expect(201)).body.data.review.id;
    await admin.patch(`/api/admin/reviews/${id}/visibility`).send({ hidden: true, reason: "Rude language" }).expect(200);

    const edit = await c.agent.put(`/api/reviews/${id}`).send({ rating: 1 }).expect(409);
    expect(edit.body.error.code).toBe("REVIEW_HIDDEN");

    // The author is told why.
    const mine = await c.agent.get(`/api/products/${c.shoe.id}/reviews/me`).expect(200);
    expect(mine.body.data.review).toMatchObject({ hidden: true, hiddenReason: "Rude language" });

    await c.agent.delete(`/api/reviews/${id}`).expect(200);
    expect(await Review.countDocuments()).toBe(0);
  });
});

describe("GET /api/products/:slug/reviews (public)", () => {
  it("lists the visible reviews with the average, the breakdown and the seller's reply", async () => {
    const { c, sellerA, admin } = await purchased();
    const second = await anotherBuyer(c);
    const third = await anotherBuyer(c);

    const first = (await review(c.agent, c.shoe.id, { rating: 5, title: "Great" }).expect(201)).body.data.review;
    await review(second.agent, c.shoe.id, { rating: 3 }).expect(201);
    const hidden = (await review(third.agent, c.shoe.id, { rating: 1, comment: "Bad" }).expect(201)).body.data.review;

    await sellerA.put(`/api/seller/reviews/${first.id}/reply`).send({ text: "Thank you!" }).expect(200);
    await admin.patch(`/api/admin/reviews/${hidden.id}/visibility`).send({ hidden: true, reason: "Spam" }).expect(200);

    // No sign-in needed.
    const res = await request(app).get(`/api/products/${c.shoe.slug}/reviews`).expect(200);
    const body = res.body.data;

    expect(body.summary).toEqual({ average: 4, count: 2, distribution: { 1: 0, 2: 0, 3: 1, 4: 0, 5: 1 } });
    expect(body.items.map((item: { rating: number }) => item.rating)).toEqual([3, 5]); // newest first, hidden left out
    expect(body.items[1]).toMatchObject({
      title: "Great",
      verified: true,
      reply: { text: "Thank you!", storeName: c.a.seller.storeName },
    });

    // Nothing that identifies a person beyond "Hanna B.".
    const text = JSON.stringify(res.body);
    for (const person of [c.customer, second.user, third.user]) {
      expect(text).not.toContain(person.email);
      expect(text).not.toContain(person.id);
    }
    expect(text).not.toContain("Bad"); // the hidden review
    expect(text).not.toContain("Spam"); // and its reason
  });

  it("sorts and paginates", async () => {
    const { c } = await purchased();
    const second = await anotherBuyer(c);
    await review(c.agent, c.shoe.id, { rating: 2 }).expect(201);
    await review(second.agent, c.shoe.id, { rating: 5 }).expect(201);
    const url = `/api/products/${c.shoe.slug}/reviews`;
    const ratings = async (query: string) =>
      (await request(app).get(`${url}${query}`).expect(200)).body.data.items.map((item: { rating: number }) => item.rating);

    expect(await ratings("?sort=newest")).toEqual([5, 2]);
    expect(await ratings("?sort=highest")).toEqual([5, 2]);
    expect(await ratings("?sort=lowest")).toEqual([2, 5]);

    const page2 = (await request(app).get(`${url}?limit=1&page=2`).expect(200)).body.data;
    expect(page2.items).toHaveLength(1);
    expect(page2.pagination).toMatchObject({ page: 2, limit: 1, total: 2, totalPages: 2 });

    await request(app).get(`${url}?sort=best`).expect(400);
    await request(app).get(`${url}?limit=500`).expect(400);
  });

  it("is empty for a product without reviews, and a 404 for a product that is not on sale", async () => {
    const { c } = await purchased();

    const empty = (await request(app).get(`/api/products/${c.shirt.slug}/reviews`).expect(200)).body.data;
    expect(empty.summary).toEqual({ average: 0, count: 0, distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } });
    expect(empty.items).toEqual([]);

    await Product.updateOne({ _id: c.shirt._id }, { status: "HIDDEN" });
    await request(app).get(`/api/products/${c.shirt.slug}/reviews`).expect(404);
    await request(app).get("/api/products/no-such-product/reviews").expect(404);
  });
});

describe("sellers", () => {
  it("shows a seller the reviews of their own products only", async () => {
    const { c, sellerA, sellerB } = await purchased();
    const second = await anotherBuyer(c);
    await review(c.agent, c.shoe.id, { rating: 5, comment: "Lovely" }).expect(201);
    const lonely = (await review(second.agent, c.shoe.id, { rating: 2 }).expect(201)).body.data.review;

    const own = (await sellerA.get("/api/seller/reviews").expect(200)).body.data;
    expect(own.items).toHaveLength(2);
    expect(own.items[0].product).toMatchObject({ id: c.shoe.id, name: "Leather Shoe" });

    expect((await sellerB.get("/api/seller/reviews").expect(200)).body.data.items).toEqual([]);

    await sellerA.put(`/api/seller/reviews/${lonely.id}/reply`).send({ text: "Sorry about that." }).expect(200);
    const unanswered = (await sellerA.get("/api/seller/reviews?unanswered=true").expect(200)).body.data.items;
    expect(unanswered.map((item: { comment?: string }) => item.comment)).toEqual(["Lovely"]);

    const twoStars = (await sellerA.get("/api/seller/reviews?rating=2").expect(200)).body.data.items;
    expect(twoStars.map((item: { id: string }) => item.id)).toEqual([lonely.id]);

    await sellerA.get("/api/seller/reviews?rating=9").expect(400);
    await sellerA.get("/api/seller/reviews?unanswered=maybe").expect(400);
  });

  it("lets a seller answer their own reviews, once, and edit the answer", async () => {
    const { c, sellerA, sellerB } = await purchased();
    const id = (await review(c.agent, c.shoe.id, good).expect(201)).body.data.review.id;

    const first = await sellerA.put(`/api/seller/reviews/${id}/reply`).send({ text: "  Thanks for buying!  " }).expect(200);
    expect(first.body.data.review.reply).toMatchObject({ text: "Thanks for buying!", storeName: c.a.seller.storeName });

    await sellerA.put(`/api/seller/reviews/${id}/reply`).send({ text: "Updated answer." }).expect(200);
    expect((await Review.findById(id))?.reply?.text).toBe("Updated answer."); // one reply, replaced

    await sellerA.put(`/api/seller/reviews/${id}/reply`).send({ text: "   " }).expect(400);
    await sellerA.put(`/api/seller/reviews/${id}/reply`).send({ text: "x".repeat(501) }).expect(400);
    await sellerA.put(`/api/seller/reviews/${id}/reply`).send({}).expect(400);

    // Another seller cannot answer it.
    await sellerB.put(`/api/seller/reviews/${id}/reply`).send({ text: "Not mine" }).expect(404);
    expect((await Review.findById(id))?.reply?.text).toBe("Updated answer.");
  });

  it("does not show or allow answers to hidden reviews, and is closed to others", async () => {
    const { c, sellerA, admin } = await purchased();
    const id = (await review(c.agent, c.shoe.id, good).expect(201)).body.data.review.id;
    await admin.patch(`/api/admin/reviews/${id}/visibility`).send({ hidden: true, reason: "Spam" }).expect(200);

    expect((await sellerA.get("/api/seller/reviews").expect(200)).body.data.items).toEqual([]);
    const reply = await sellerA.put(`/api/seller/reviews/${id}/reply`).send({ text: "Hello" }).expect(409);
    expect(reply.body.error.code).toBe("REVIEW_HIDDEN");

    await request(app).get("/api/seller/reviews").expect(401);
    await c.agent.get("/api/seller/reviews").expect(403);
    await admin.get("/api/seller/reviews").expect(403);

    await Seller.updateOne({ _id: c.a.seller._id }, { status: "SUSPENDED" });
    const suspended = await sellerA.get("/api/seller/reviews").expect(403);
    expect(suspended.body.error.code).toBe("SELLER_NOT_ACTIVE");
  });
});

describe("admin moderation", () => {
  it("lists every review with its author, and filters", async () => {
    const { c, admin } = await purchased();
    const second = await anotherBuyer(c);
    await review(c.agent, c.shoe.id, { rating: 5 }).expect(201);
    const bad = (await review(second.agent, c.shoe.id, { rating: 1, comment: "Terrible" }).expect(201)).body.data.review;
    await admin.patch(`/api/admin/reviews/${bad.id}/visibility`).send({ hidden: true, reason: "Insult" }).expect(200);

    const all = (await admin.get("/api/admin/reviews").expect(200)).body.data;
    expect(all.items).toHaveLength(2);
    expect(all.items[0]).toMatchObject({
      rating: 1,
      hidden: true,
      hiddenReason: "Insult",
      product: { name: "Leather Shoe" },
      author: { email: second.user.email },
    });

    const hidden = (await admin.get("/api/admin/reviews?hidden=true").expect(200)).body.data.items;
    expect(hidden.map((item: { id: string }) => item.id)).toEqual([bad.id]);
    const visible = (await admin.get("/api/admin/reviews?hidden=false").expect(200)).body.data.items;
    expect(visible).toHaveLength(1);
    const fives = (await admin.get("/api/admin/reviews?rating=5").expect(200)).body.data.items;
    expect(fives).toHaveLength(1);

    await admin.get("/api/admin/reviews?hidden=maybe").expect(400);
  });

  it("insists on a reason to hide, and clears it when the review is shown again", async () => {
    const { c, admin } = await purchased();
    const id = (await review(c.agent, c.shoe.id, good).expect(201)).body.data.review.id;
    const url = `/api/admin/reviews/${id}/visibility`;

    await admin.patch(url).send({ hidden: true }).expect(400);
    await admin.patch(url).send({ hidden: true, reason: "   " }).expect(400);
    await admin.patch(url).send({ reason: "no flag" }).expect(400);
    expect((await Review.findById(id))?.isHidden).toBe(false);

    await admin.patch(url).send({ hidden: true, reason: "Contains a phone number" }).expect(200);
    const hidden = (await Review.findById(id))!;
    expect(hidden).toMatchObject({ isHidden: true, hiddenReason: "Contains a phone number" });
    expect(hidden.hiddenBy).toBeDefined();

    await admin.patch(url).send({ hidden: false }).expect(200);
    const shown = (await Review.findById(id))!;
    expect(shown.isHidden).toBe(false);
    expect(shown.hiddenReason).toBeUndefined();
    expect(shown.hiddenBy).toBeUndefined();
  });

  it("is for admins only, and a 404 for an unknown review", async () => {
    const { c, sellerA, admin } = await purchased();
    const id = (await review(c.agent, c.shoe.id, good).expect(201)).body.data.review.id;
    const body = { hidden: true, reason: "Spam" };

    await request(app).get("/api/admin/reviews").expect(401);
    await request(app).patch(`/api/admin/reviews/${id}/visibility`).send(body).expect(401);
    for (const agent of [c.agent, sellerA]) {
      await agent.get("/api/admin/reviews").expect(403);
      await agent.patch(`/api/admin/reviews/${id}/visibility`).send(body).expect(403);
    }

    await admin.patch("/api/admin/reviews/507f1f77bcf86cd799439011/visibility").send(body).expect(404);
    await admin.patch("/api/admin/reviews/not-an-id/visibility").send(body).expect(400);
  });
});