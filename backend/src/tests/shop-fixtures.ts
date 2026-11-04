import { ProductVariant } from "../models/ProductVariant";
import { createSellerUser, createUser, loginAs, type Agent } from "./helpers";
import { addProduct, makeCategory } from "./public-fixtures";

/**
 * Two sellers, a shoe (1,000 ETB, 10% off so 900, stock 10) from seller A, a shirt
 * (500 ETB, stock 4) from seller B, and a signed-in customer.
 */
export async function shop() {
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

export type Shop = Awaited<ReturnType<typeof shop>>;

export const addToCart = (agent: Agent, variantId: string, quantity = 1) =>
  agent.post("/api/cart/items").send({ variantId, quantity }).expect(200);

export const validAddress = {
  fullName: "Hanna Bekele",
  phone: "0911223344",
  region: "Oromia",
  city: "Jimma",
};

/** Saves an address for the signed-in user and returns it. */
export async function addressFor(agent: Agent, overrides: Record<string, unknown> = {}) {
  const res = await agent
    .post("/api/addresses")
    .send({ ...validAddress, ...overrides })
    .expect(201);
  return res.body.data.address as { id: string };
}