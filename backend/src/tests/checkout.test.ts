import { randomUUID } from "crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { env } from "../config/env";
import { Cart } from "../models/Cart";
import { Payment } from "../models/Payment";
import { Product } from "../models/Product";
import { setPaymentProvider, type ChargeResult, type PaymentProvider } from "../services/payments";
import { app, createAdminAgent, createUser, loginAs, type Agent } from "./helpers";
import { addToCart, addressFor, shop } from "./shop-fixtures";

/** A provider that counts how often it is asked to charge. */
class CountingProvider implements PaymentProvider {
  readonly name = "counting";
  calls = 0;

  constructor(
    private readonly outcome: ChargeResult | Error,
    private readonly delayMs = 0,
  ) {}

  async charge(): Promise<ChargeResult> {
    this.calls += 1;
    if (this.delayMs) await new Promise((resolve) => setTimeout(resolve, this.delayMs));
    if (this.outcome instanceof Error) throw this.outcome;
    return this.outcome;
  }
}

/** A customer with 2 shoes (900 each) and 1 shirt (500) in the cart and a saved address. Total: 2,600. */
async function readyToPay() {
  const c = await shop();
  await addToCart(c.agent, c.shoeVariant.id, 2);
  await addToCart(c.agent, c.shirtVariant.id, 1);
  const address = await addressFor(c.agent);
  return { ...c, addressId: address.id, total: 2600 };
}

type Ready = Awaited<ReturnType<typeof readyToPay>>;

const body = (c: Ready, overrides: Record<string, unknown> = {}) => ({
  addressId: c.addressId,
  method: "MOCK_CARD",
  expectedTotal: c.total,
  ...overrides,
});

const pay = (agent: Agent, payload: Record<string, unknown>, key: string = randomUUID()) =>
  agent.post("/api/checkout").set("Idempotency-Key", key).send(payload);

describe("access", () => {
  it("needs a signed-in customer or seller", async () => {
    await request(app).get("/api/checkout/quote").expect(401);
    await request(app).post("/api/checkout").send({}).expect(401);

    const admin = await createAdminAgent();
    await admin.get("/api/checkout/quote").expect(403);
    await admin.post("/api/checkout").send({}).expect(403);
  });
});

describe("GET /api/checkout/quote", () => {
  it("returns the order review with the default address", async () => {
    const c = await readyToPay();
    const res = await c.agent.get("/api/checkout/quote").expect(200);
    const quote = res.body.data.quote;

    expect(quote).toMatchObject({
      canPay: true,
      total: 2600,
      allowSimulation: true,
      address: { id: c.addressId, isDefault: true },
    });
    expect(quote.cart.groups).toHaveLength(2);
    expect(quote.cart.deliveryTotal).toBe(300);
    expect(quote.paymentMethods.map((m: { id: string }) => m.id)).toEqual(["MOCK_CARD", "CASH_ON_DELIVERY"]);
    expect(quote.addresses).toHaveLength(1);
  });

  it("cannot be paid without an address or without items", async () => {
    const c = await shop();
    await addToCart(c.agent, c.shoeVariant.id);

    const noAddress = await c.agent.get("/api/checkout/quote").expect(200);
    expect(noAddress.body.data.quote).toMatchObject({ address: null, canPay: false });

    await c.agent.delete("/api/cart").expect(200);
    await addressFor(c.agent);
    const emptyCart = await c.agent.get("/api/checkout/quote").expect(200);
    expect(emptyCart.body.data.quote).toMatchObject({ canPay: false, total: 0 });
  });

  it("quotes for a chosen address, and never for someone else's", async () => {
    const c = await readyToPay();
    const second = await addressFor(c.agent, { fullName: "Second Person" });

    const chosen = await c.agent.get(`/api/checkout/quote?addressId=${second.id}`).expect(200);
    expect(chosen.body.data.quote.address.id).toBe(second.id);

    const other = await createUser();
    const otherAgent = await loginAs(other.email);
    const theirs = await addressFor(otherAgent);
    await c.agent.get(`/api/checkout/quote?addressId=${theirs.id}`).expect(404);
    await c.agent.get("/api/checkout/quote?addressId=not-an-id").expect(400);
  });

  it("only offers the outcome selector when simulation is allowed", async () => {
    const c = await readyToPay();
    const before = env.ALLOW_PAYMENT_SIMULATION;
    env.ALLOW_PAYMENT_SIMULATION = "false";
    try {
      const res = await c.agent.get("/api/checkout/quote").expect(200);
      expect(res.body.data.quote.allowSimulation).toBe(false);
    } finally {
      env.ALLOW_PAYMENT_SIMULATION = before;
    }
  });
});

describe("POST /api/checkout: outcomes", () => {
  it("records a successful payment for the server-calculated total", async () => {
    const c = await readyToPay();
    const res = await pay(c.agent, body(c)).expect(201);

    expect(res.body.data.replayed).toBe(false);
    expect(res.body.data.payment).toMatchObject({
      status: "SUCCESSFUL",
      method: "MOCK_CARD",
      amount: 2600,
      currency: "ETB",
    });
    expect(res.body.data.payment.reference).toMatch(/^PAY-[A-F0-9]{10}$/);

    const saved = await Payment.findOne();
    expect(saved).toMatchObject({ amount: 2600, provider: "mock", status: "SUCCESSFUL" });
    expect(saved?.providerReference).toMatch(/^MOCKTX-/);
    expect(saved?.user.toString()).toBe(c.customer.id);

    // Orders (and clearing the cart) arrive in Phase 6.
    const cart = await Cart.findOne({ user: c.customer._id });
    expect(cart?.items).toHaveLength(2);
  });

  it("can simulate a failed and a pending card payment", async () => {
    const c = await readyToPay();

    const failed = await pay(c.agent, body(c, { simulate: "failed" })).expect(201);
    expect(failed.body.data.payment).toMatchObject({ status: "FAILED" });
    expect(failed.body.data.payment.failureReason).toMatch(/declined/i);

    const pending = await pay(c.agent, body(c, { simulate: "pending" })).expect(201);
    expect(pending.body.data.payment.status).toBe("PENDING");
  });

  it("keeps cash on delivery pending whatever is simulated", async () => {
    const c = await readyToPay();
    const res = await pay(c.agent, body(c, { method: "CASH_ON_DELIVERY", simulate: "success" })).expect(201);

    expect(res.body.data.payment).toMatchObject({ status: "PENDING", method: "CASH_ON_DELIVERY", amount: 2600 });
  });

  it("ignores the simulated outcome when simulation is switched off", async () => {
    const c = await readyToPay();
    const before = env.ALLOW_PAYMENT_SIMULATION;
    env.ALLOW_PAYMENT_SIMULATION = "false";
    try {
      const res = await pay(c.agent, body(c, { simulate: "failed" })).expect(201);
      expect(res.body.data.payment.status).toBe("SUCCESSFUL");
    } finally {
      env.ALLOW_PAYMENT_SIMULATION = before;
    }
  });

  it("turns a provider outage into a failed payment, not a server error", async () => {
    const c = await readyToPay();
    setPaymentProvider(new CountingProvider(new Error("network down")));

    const res = await pay(c.agent, body(c)).expect(201);
    expect(res.body.data.payment.status).toBe("FAILED");
    expect(res.body.data.payment.failureReason).toMatch(/unavailable/i);
  });

  it("lets the customer try again with a new key after a failure", async () => {
    const c = await readyToPay();

    await pay(c.agent, body(c, { simulate: "failed" })).expect(201);
    const retry = await pay(c.agent, body(c)).expect(201);

    expect(retry.body.data.payment.status).toBe("SUCCESSFUL");
    expect(await Payment.countDocuments()).toBe(2);
  });
});

describe("POST /api/checkout: idempotency", () => {
  it("returns the original result when the same request is repeated", async () => {
    const c = await readyToPay();
    const provider = new CountingProvider({ status: "SUCCESSFUL", providerReference: "X-1" });
    setPaymentProvider(provider);
    const key = randomUUID();

    const first = await pay(c.agent, body(c), key).expect(201);
    const second = await pay(c.agent, body(c), key).expect(200);

    expect(second.body.data.replayed).toBe(true);
    expect(second.body.data.payment.id).toBe(first.body.data.payment.id);
    expect(provider.calls).toBe(1);
    expect(await Payment.countDocuments()).toBe(1);
  });

  it("charges only once when two identical requests arrive at the same moment", async () => {
    const c = await readyToPay();
    const provider = new CountingProvider({ status: "SUCCESSFUL", providerReference: "X-2" }, 60);
    setPaymentProvider(provider);
    const key = randomUUID();

    const responses = await Promise.all([pay(c.agent, body(c), key), pay(c.agent, body(c), key)]);
    const statuses = responses.map((response) => response.status).sort();

    expect(statuses[0]).toBeGreaterThanOrEqual(200);
    expect(statuses).toContain(201);
    for (const status of statuses) expect([200, 201, 409]).toContain(status);
    expect(provider.calls).toBe(1);
    expect(await Payment.countDocuments()).toBe(1);
  });

  it("refuses to reuse a key for a different payment", async () => {
    const c = await readyToPay();
    const key = randomUUID();

    await pay(c.agent, body(c), key).expect(201);
    const res = await pay(c.agent, body(c, { method: "CASH_ON_DELIVERY" }), key).expect(422);

    expect(res.body.error.code).toBe("IDEMPOTENCY_KEY_REUSED");
    expect(await Payment.countDocuments()).toBe(1);
  });

  it("requires a well-formed key", async () => {
    const c = await readyToPay();

    const missing = await c.agent.post("/api/checkout").send(body(c)).expect(400);
    expect(missing.body.error.code).toBe("IDEMPOTENCY_KEY_REQUIRED");

    await pay(c.agent, body(c), "short").expect(400);
    await pay(c.agent, body(c), "has spaces in the key!").expect(400);
    expect(await Payment.countDocuments()).toBe(0);
  });

  it("keeps keys separate for different customers", async () => {
    const c = await readyToPay();
    const key = randomUUID();
    await pay(c.agent, body(c), key).expect(201);

    const other = await readyToPay(); // a second shop with its own customer
    await pay(other.agent, body(other), key).expect(201);

    expect(await Payment.countDocuments()).toBe(2);
  });
});

describe("POST /api/checkout: safeguards", () => {
  it("refuses when the total shown is not the real total", async () => {
    const c = await readyToPay();

    const res = await pay(c.agent, body(c, { expectedTotal: 1 })).expect(409);
    expect(res.body.error).toMatchObject({ code: "PRICE_CHANGED", details: { currentTotal: 2600 } });
    expect(await Payment.countDocuments()).toBe(0);
  });

  it("refuses when a price changes between the review and the payment", async () => {
    const c = await readyToPay();
    await Product.updateOne({ _id: c.shoe._id }, { discountPercent: 20 }); // 800 each now: total 2,400

    const res = await pay(c.agent, body(c)).expect(409);
    expect(res.body.error).toMatchObject({ code: "PRICE_CHANGED", details: { currentTotal: 2400 } });

    const retry = await pay(c.agent, body(c, { expectedTotal: 2400 })).expect(201);
    expect(retry.body.data.payment.amount).toBe(2400);
  });

  it("refuses an empty cart, or one with items that cannot be bought", async () => {
    const c = await readyToPay();
    await Product.updateOne({ _id: c.shoe._id }, { status: "HIDDEN" });

    const blocked = await pay(c.agent, body(c)).expect(409);
    expect(blocked.body.error.code).toBe("CART_NOT_READY");

    await c.agent.delete("/api/cart").expect(200);
    const empty = await pay(c.agent, body(c, { expectedTotal: 0 })).expect(409);
    expect(empty.body.error.code).toBe("CART_NOT_READY");
    expect(await Payment.countDocuments()).toBe(0);
  });

  it("only accepts the customer's own address", async () => {
    const c = await readyToPay();
    const other = await createUser();
    const theirs = await addressFor(await loginAs(other.email));

    await pay(c.agent, body(c, { addressId: theirs.id })).expect(404);
    await pay(c.agent, body(c, { addressId: "507f1f77bcf86cd799439011" })).expect(404);
    expect(await Payment.countDocuments()).toBe(0);
  });

  it("validates the request", async () => {
    const c = await readyToPay();

    await pay(c.agent, body(c, { method: "BITCOIN" })).expect(400);
    await pay(c.agent, body(c, { expectedTotal: 25.5 })).expect(400);
    await pay(c.agent, body(c, { expectedTotal: -5 })).expect(400);
    await pay(c.agent, body(c, { addressId: "nope" })).expect(400);
    await pay(c.agent, body(c, { simulate: "explode" })).expect(400);
    await pay(c.agent, { method: "MOCK_CARD", expectedTotal: 2600 }).expect(400);
  });

  it("takes the customer from the session, never from the request", async () => {
    const c = await readyToPay();
    const other = await createUser();

    await pay(c.agent, body(c, { user: other.id })).expect(201);
    expect((await Payment.findOne())?.user.toString()).toBe(c.customer.id);
  });
});