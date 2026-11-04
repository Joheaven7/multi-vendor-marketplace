import request from "supertest";
import { describe, expect, it } from "vitest";
import { Address } from "../models/Address";
import { app, createAdminAgent, createSellerUser, createUser, loginAs, type Agent } from "./helpers";

const valid = {
  label: "Home",
  fullName: "Hanna Bekele",
  phone: "0911223344",
  region: "Oromia",
  city: "Jimma",
  subcity: "Hirmata",
  details: "Near the bridge",
};

const create = (agent: Agent, overrides: Record<string, unknown> = {}) =>
  agent.post("/api/addresses").send({ ...valid, ...overrides });

async function customer() {
  const user = await createUser();
  return { user, agent: await loginAs(user.email) };
}

const listOf = async (agent: Agent) =>
  (await agent.get("/api/addresses").expect(200)).body.data.addresses as { id: string; fullName: string; isDefault: boolean }[];

describe("access", () => {
  it("needs a signed-in customer or seller", async () => {
    await request(app).get("/api/addresses").expect(401);

    const admin = await createAdminAgent();
    await admin.get("/api/addresses").expect(403);

    const { user } = await createSellerUser("ACTIVE");
    await (await loginAs(user.email)).get("/api/addresses").expect(200);
  });
});

describe("creating", () => {
  it("makes the first address the default and keeps only one default", async () => {
    const { agent } = await customer();

    const first = await create(agent, { fullName: "First Person" }).expect(201);
    expect(first.body.data.address).toMatchObject({ fullName: "First Person", isDefault: true });

    const second = await create(agent, { fullName: "Second Person" }).expect(201);
    expect(second.body.data.address.isDefault).toBe(false);

    await create(agent, { fullName: "Third Person", isDefault: true }).expect(201);
    const addresses = await listOf(agent);
    expect(addresses.filter((a) => a.isDefault).map((a) => a.fullName)).toEqual(["Third Person"]);
  });

  it("lists the default first, then the newest", async () => {
    const { agent } = await customer();
    await create(agent, { fullName: "Alpha One" }).expect(201);
    await create(agent, { fullName: "Bravo Two" }).expect(201);
    await create(agent, { fullName: "Charlie Three" }).expect(201);

    expect((await listOf(agent)).map((a) => a.fullName)).toEqual(["Alpha One", "Charlie Three", "Bravo Two"]);
  });

  it("allows at most 10 addresses", async () => {
    const { agent } = await customer();
    for (let i = 1; i <= 10; i += 1) await create(agent, { fullName: `Person ${i}` }).expect(201);

    const res = await create(agent, { fullName: "One Too Many" }).expect(409);
    expect(res.body.error.code).toBe("ADDRESS_LIMIT");
  });

  it("validates the data", async () => {
    const { agent } = await customer();

    const res = await create(agent, { region: "Atlantis", phone: "12345", fullName: "A" }).expect(400);
    const paths = res.body.error.details.map((d: { path: string }) => d.path);
    expect(paths).toEqual(expect.arrayContaining(["region", "phone", "fullName"]));

    await create(agent, { city: "" }).expect(400);
  });

  it("takes the owner from the session, never from the body", async () => {
    const { user, agent } = await customer();
    const other = await createUser();

    await create(agent, { user: other.id }).expect(201);

    const saved = await Address.findOne();
    expect(saved?.user.toString()).toBe(user.id);
  });
});

describe("updating", () => {
  it("changes the fields and clears the ones left out", async () => {
    const { agent } = await customer();
    const created = await create(agent).expect(201);
    const id = created.body.data.address.id;

    const updated = await agent
      .put(`/api/addresses/${id}`)
      .send({ fullName: "New Name", phone: "0922334455", region: "Amhara", city: "Bahir Dar" })
      .expect(200);

    expect(updated.body.data.address).toMatchObject({ fullName: "New Name", region: "Amhara", city: "Bahir Dar" });
    expect(updated.body.data.address.label).toBeUndefined();
    expect(updated.body.data.address.details).toBeUndefined();
  });

  it("can make an address the default, but cannot leave the account without one", async () => {
    const { agent } = await customer();
    const first = (await create(agent, { fullName: "First Person" }).expect(201)).body.data.address;
    const second = (await create(agent, { fullName: "Second Person" }).expect(201)).body.data.address;

    await agent.put(`/api/addresses/${second.id}`).send({ ...valid, fullName: "Second Person", isDefault: true }).expect(200);
    expect((await listOf(agent))[0].id).toBe(second.id);

    // Asking for "not default" on the default address changes nothing.
    await agent.put(`/api/addresses/${second.id}`).send({ ...valid, fullName: "Second Person", isDefault: false }).expect(200);
    expect((await listOf(agent)).filter((a) => a.isDefault)).toHaveLength(1);
    expect((await listOf(agent)).find((a) => a.id === first.id)?.isDefault).toBe(false);
  });
});

describe("default address", () => {
  it("can be changed with its own endpoint", async () => {
    const { agent } = await customer();
    await create(agent, { fullName: "First Person" }).expect(201);
    const second = (await create(agent, { fullName: "Second Person" }).expect(201)).body.data.address;

    await agent.patch(`/api/addresses/${second.id}/default`).expect(200);

    const addresses = await listOf(agent);
    expect(addresses[0]).toMatchObject({ id: second.id, isDefault: true });
    expect(addresses.filter((a) => a.isDefault)).toHaveLength(1);
  });

  it("moves to the newest remaining address when the default is deleted", async () => {
    const { agent } = await customer();
    const first = (await create(agent, { fullName: "Alpha One" }).expect(201)).body.data.address;
    await create(agent, { fullName: "Bravo Two" }).expect(201);
    await create(agent, { fullName: "Charlie Three" }).expect(201);

    await agent.delete(`/api/addresses/${first.id}`).expect(200);

    const addresses = await listOf(agent);
    expect(addresses).toHaveLength(2);
    expect(addresses[0]).toMatchObject({ fullName: "Charlie Three", isDefault: true });
  });

  it("deleting the last address leaves an empty book", async () => {
    const { agent } = await customer();
    const only = (await create(agent).expect(201)).body.data.address;

    await agent.delete(`/api/addresses/${only.id}`).expect(200);
    expect(await listOf(agent)).toEqual([]);
  });
});

describe("isolation", () => {
  it("hides one customer's addresses from another", async () => {
    const alice = await customer();
    const bob = await customer();
    const address = (await create(alice.agent).expect(201)).body.data.address;
    const url = `/api/addresses/${address.id}`;

    expect(await listOf(bob.agent)).toEqual([]);
    await bob.agent.put(url).send({ ...valid, fullName: "Hijacked Name" }).expect(404);
    await bob.agent.patch(`${url}/default`).expect(404);
    await bob.agent.delete(url).expect(404);

    const untouched = await Address.findById(address.id);
    expect(untouched?.fullName).toBe("Hanna Bekele");
  });

  it("rejects malformed and unknown ids", async () => {
    const { agent } = await customer();

    await agent.delete("/api/addresses/not-an-id").expect(400);
    await agent.delete("/api/addresses/507f1f77bcf86cd799439011").expect(404);
  });
});