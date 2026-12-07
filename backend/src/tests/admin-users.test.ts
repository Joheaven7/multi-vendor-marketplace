import request from "supertest";
import { describe, expect, it } from "vitest";
import { User } from "../models/User";
import { PASSWORD, app, createAdminAgent, createSellerUser, createUser, loginAs } from "./helpers";

describe("GET /api/admin/users", () => {
  it("is for admins only", async () => {
    await request(app).get("/api/admin/users").expect(401);

    const customer = await loginAs((await createUser()).email);
    await customer.get("/api/admin/users").expect(403);

    const seller = await loginAs((await createSellerUser("ACTIVE")).user.email);
    await seller.get("/api/admin/users").expect(403);
  });

  it("filters by role, status and search, and paginates", async () => {
    const alice = await createUser({ name: "Alice Buyer", email: "alice@example.com" });
    await createUser({ name: "Bob Suspended", email: "bob@example.com", status: "SUSPENDED" });
    await createSellerUser("ACTIVE");
    const admin = await createAdminAgent();

    const customers = await admin.get("/api/admin/users?role=CUSTOMER").expect(200);
    expect(customers.body.data.items.map((u: { email: string }) => u.email)).toEqual([
      "bob@example.com",
      "alice@example.com",
    ]);

    const suspended = await admin.get("/api/admin/users?status=SUSPENDED").expect(200);
    expect(suspended.body.data.items).toHaveLength(1);
    expect(suspended.body.data.items[0].email).toBe("bob@example.com");

    const searched = await admin.get("/api/admin/users?search=alice").expect(200);
    expect(searched.body.data.items).toHaveLength(1);
    expect(searched.body.data.items[0].id).toBe(alice.id);

    const page2 = await admin.get("/api/admin/users?limit=2&page=2").expect(200);
    expect(page2.body.data.items).toHaveLength(2);
    expect(page2.body.data.pagination).toMatchObject({ page: 2, limit: 2, total: 4, totalPages: 2 });

    await admin.get("/api/admin/users?role=NOPE").expect(400);
    await admin.get("/api/admin/users?status=NOPE").expect(400);
  });
});

describe("PATCH /api/admin/users/:id/suspend and /reactivate", () => {
  it("is for admins only and validates ids", async () => {
    const target = await createUser();
    const customer = await loginAs((await createUser()).email);
    await customer.patch(`/api/admin/users/${target.id}/suspend`).expect(403);
    await customer.patch(`/api/admin/users/${target.id}/reactivate`).expect(403);

    const admin = await createAdminAgent();
    await admin.patch("/api/admin/users/not-an-id/suspend").expect(400);
    await admin.patch("/api/admin/users/507f1f77bcf86cd799439011/suspend").expect(404);
    await admin.patch("/api/admin/users/507f1f77bcf86cd799439011/reactivate").expect(404);
  });

  it("suspends a customer, revokes all refresh sessions, and reactivates them", async () => {
    const customer = await createUser({ email: "shopper@example.com" });
    const sessionA = await loginAs(customer.email);
    const sessionB = await loginAs(customer.email);
    const admin = await createAdminAgent();

    const suspended = await admin.patch(`/api/admin/users/${customer.id}/suspend`).expect(200);
    expect(suspended.body.data.user.status).toBe("SUSPENDED");

    const saved = await User.findById(customer.id).select("+sessions");
    expect(saved?.sessions).toHaveLength(0);

    // Existing access tokens are rejected immediately and refresh tokens cannot renew.
    const meRes = await sessionA.get("/api/auth/me").expect(403);
    expect(meRes.body.error.code).toBe("ACCOUNT_SUSPENDED");
    await sessionB.post("/api/auth/refresh").expect(401);
    await request(app)
      .post("/api/auth/login")
      .send({ email: customer.email, password: PASSWORD })
      .expect(403);

    // Suspending again is a 409 conflict.
    await admin.patch(`/api/admin/users/${customer.id}/suspend`).expect(409);

    // Reactivate restores login access.
    const reactivated = await admin.patch(`/api/admin/users/${customer.id}/reactivate`).expect(200);
    expect(reactivated.body.data.user.status).toBe("ACTIVE");
    await admin.patch(`/api/admin/users/${customer.id}/reactivate`).expect(409);

    const freshSession = await loginAs(customer.email);
    await freshSession.get("/api/auth/me").expect(200);
  });

  it("can suspend a seller account", async () => {
    const { user } = await createSellerUser("ACTIVE");
    const sellerAgent = await loginAs(user.email);
    const admin = await createAdminAgent();

    await admin.patch(`/api/admin/users/${user.id}/suspend`).expect(200);
    await sellerAgent.get("/api/auth/me").expect(403);
  });

  it("refuses suspending another admin or yourself", async () => {
    const otherAdmin = await createUser({ role: "ADMIN" });
    const selfAdmin = await createUser({ role: "ADMIN" });
    const agent = await loginAs(selfAdmin.email);

    await agent.patch(`/api/admin/users/${otherAdmin.id}/suspend`).expect(403);
    await agent.patch(`/api/admin/users/${selfAdmin.id}/suspend`).expect(403);
  });
});
