import { expect, test } from "@playwright/test";
import { DEMO_CUSTOMER_EMAIL, clearCart, signIn } from "./helpers";

test.describe("Shopping and cart journey", () => {
  test("browse shop, search, view product, add to cart, change quantity, and remove", async ({ page }) => {
    await signIn(page, DEMO_CUSTOMER_EMAIL);

    // Clear cart first if previous runs left items behind.
    await clearCart(page);

    await page.goto("/shop");
    await expect(page.locator("#main").getByRole("heading", { name: "Shop" })).toBeVisible();

    const searchInput = page.getByRole("searchbox", { name: "Search products" }).first();
    await searchInput.fill("Earbuds");
    await searchInput.press("Enter");

    await expect(page).toHaveURL(/\/search\?q=Earbuds/);
    await page.getByRole("link", { name: /Zenith Wireless Earbuds/i }).first().click();

    await expect(page).toHaveURL(/\/product\/zenith-wireless-earbuds/);
    await page.getByRole("button", { name: "Add to cart" }).click();
    await expect(page.getByText("Added to cart").first()).toBeVisible();

    await page.goto("/cart");
    await expect(page.getByRole("link", { name: "Zenith Wireless Earbuds" }).first()).toBeVisible();

    await page.getByRole("button", { name: "Increase quantity" }).first().click();
    await expect(page.getByRole("group", { name: "Quantity" }).first()).toContainText("2");

    await page.getByRole("button", { name: /Remove Zenith Wireless Earbuds from cart/i }).click();
    await expect(page.getByRole("heading", { name: "Your cart is empty" })).toBeVisible();
  });
});
