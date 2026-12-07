import { expect, test } from "@playwright/test";
import {
  DEMO_CUSTOMER_EMAIL,
  DEMO_SELLER_ABEBE_EMAIL,
  addEarbudsToCart,
  clearCart,
  ensureAddressSelected,
  parseEtb,
  signIn,
} from "./helpers";

test.describe("Seller order fulfillment journey", () => {
  test("seller confirms, prepares, ships, and delivers an order and dashboard updates", async ({ browser }) => {
    // 1. Place a fresh Cash-on-Delivery order for Abebe Electronics as the demo customer.
    const customerContext = await browser.newContext();
    const customerPage = await customerContext.newPage();
    await signIn(customerPage, DEMO_CUSTOMER_EMAIL);

    await clearCart(customerPage);

    await addEarbudsToCart(customerPage);
    await customerPage.goto("/checkout");
    await ensureAddressSelected(customerPage);
    await customerPage.getByRole("radio", { name: /Cash on delivery/i }).click();
    await customerPage.getByRole("button", { name: /Place order \(pay on delivery\)/i }).first().click();

    await expect(customerPage.getByRole("heading", { name: "Order placed: pay on delivery" })).toBeVisible();
    const sellerOrderCode = (await customerPage.locator("section[aria-labelledby='order-heading'] .font-mono").first().textContent())?.trim();
    expect(sellerOrderCode).toBeTruthy();
    await customerContext.close();

    // 2. Sign in as Abebe and capture initial dashboard numbers.
    const sellerContext = await browser.newContext();
    const sellerPage = await sellerContext.newPage();
    await signIn(sellerPage, DEMO_SELLER_ABEBE_EMAIL);

    await sellerPage.goto("/seller");
    const ordersCard = sellerPage.locator("a", { hasText: "Orders to handle" });
    await expect(ordersCard).toBeVisible();
    const beforeOpen = Number((await ordersCard.locator("p").nth(1).textContent())?.trim());

    const totalEarnedCard = sellerPage.getByText("Total earned", { exact: true }).locator("..");
    const beforeEarned = parseEtb((await totalEarnedCard.locator("p").nth(1).textContent()) ?? "0");

    // 3. Open the new order and move it through all 4 seller steps.
    await sellerPage.goto("/seller/orders");
    await sellerPage.getByLabel("Search by order number").fill(sellerOrderCode!);
    await sellerPage.getByRole("link", { name: new RegExp(sellerOrderCode!) }).first().click();

    await sellerPage.getByRole("button", { name: "Confirm order" }).click();
    await expect(sellerPage.getByRole("button", { name: "Start preparing" })).toBeVisible();

    await sellerPage.getByRole("button", { name: "Start preparing" }).click();
    await expect(sellerPage.getByRole("button", { name: "Mark as shipped" })).toBeVisible();

    await sellerPage.getByRole("button", { name: "Mark as shipped" }).click();
    await expect(sellerPage.getByRole("button", { name: "Mark as delivered" })).toBeVisible();

    await sellerPage.getByRole("button", { name: "Mark as delivered" }).click();
    await sellerPage.getByRole("dialog").getByRole("button", { name: "Mark as delivered" }).click();

    await expect(sellerPage.getByText("This order was delivered. Your earnings are final.")).toBeVisible();

    // 4. Verify dashboard numbers updated.
    await sellerPage.goto("/seller");
    await expect(ordersCard).toBeVisible();
    const afterOpen = Number((await ordersCard.locator("p").nth(1).textContent())?.trim());
    const afterEarned = parseEtb((await totalEarnedCard.locator("p").nth(1).textContent()) ?? "0");

    expect(afterOpen).toBeLessThan(beforeOpen);
    expect(afterEarned).toBeGreaterThan(beforeEarned);
    await sellerContext.close();
  });
});
