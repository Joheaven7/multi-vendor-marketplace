import { expect, test } from "@playwright/test";
import { DEMO_CUSTOMER_EMAIL, addEarbudsToCart, clearCart, ensureAddressSelected, signIn } from "./helpers";

test.describe("Checkout journeys", () => {
  test("card failure, card success, and cash on delivery appear in order history", async ({ page }) => {
    await signIn(page, DEMO_CUSTOMER_EMAIL);

    // Ensure cart starts with only the test item.
    await clearCart(page);

    await addEarbudsToCart(page);
    await page.goto("/checkout");
    await expect(page.getByRole("heading", { name: "Checkout" })).toBeVisible();
    await ensureAddressSelected(page);

    // 1. Simulated card failure keeps cart intact and lets the customer try again.
    await page.getByRole("radio", { name: /Card \(demo\)/i }).click();
    await page.getByLabel("Demo: choose what happens").selectOption("failed");
    await page.getByRole("button", { name: /^Pay /i }).first().click();

    await expect(page.getByRole("heading", { name: "Payment failed" })).toBeVisible();
    await page.getByRole("button", { name: "Try again" }).click();

    // 2. Simulated card success places the order and links to order history.
    await page.getByRole("radio", { name: /Card \(demo\)/i }).click();
    await page.getByLabel("Demo: choose what happens").selectOption("success");
    await page.getByRole("button", { name: /^Pay /i }).first().click();

    await expect(page.getByRole("heading", { name: "Order placed" })).toBeVisible();
    const cardHeading = await page.getByRole("heading", { name: /^Order #\d+/ }).textContent();
    const cardOrderNumber = cardHeading?.match(/#(\d+)/)?.[1];
    expect(cardOrderNumber).toBeTruthy();

    await page.goto("/dashboard/orders");
    await expect(page.getByRole("link", { name: `Order #${cardOrderNumber}` })).toBeVisible();

    // 3. Cash on delivery places a pending order and appears in order history.
    await addEarbudsToCart(page);
    await page.goto("/checkout");
    await ensureAddressSelected(page);
    await page.getByRole("radio", { name: /Cash on delivery/i }).click();
    await page.getByRole("button", { name: /Place order \(pay on delivery\)/i }).first().click();

    await expect(page.getByRole("heading", { name: "Order placed: pay on delivery" })).toBeVisible();
    const codHeading = await page.getByRole("heading", { name: /^Order #\d+/ }).textContent();
    const codOrderNumber = codHeading?.match(/#(\d+)/)?.[1];
    expect(codOrderNumber).toBeTruthy();

    await page.goto("/dashboard/orders");
    await expect(page.getByRole("link", { name: `Order #${codOrderNumber}` })).toBeVisible();
  });
});
