import { expect, test } from "@playwright/test";
import { DEMO_CUSTOMER_EMAIL, DEMO_PASSWORD } from "./helpers";

test.describe("Authentication journeys", () => {
  test("redirects unauthenticated user to login and returns to the requested page after sign-in", async ({ page }) => {
    await page.goto("/dashboard/orders");
    await expect(page).toHaveURL(/\/login\?next=%2Fdashboard%2Forders/);

    await page.getByLabel(/^Email/).fill(DEMO_CUSTOMER_EMAIL);
    await page.getByRole("textbox", { name: "Password", exact: true }).fill(DEMO_PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();

    await expect(page).toHaveURL(/\/dashboard\/orders$/);
    await expect(page.getByRole("heading", { name: "My orders" })).toBeVisible();
  });

  test("signs up a new customer account and lands in dashboard", async ({ page }) => {
    const email = `e2e.buyer.${Date.now()}@example.com`;

    await page.goto("/register");
    await page.getByLabel(/^Full name/).fill("E2E Shopper");
    await page.getByLabel(/^Email/).fill(email);
    await page.getByLabel(/^Phone/).fill("0911998877");
    await page.getByRole("textbox", { name: "Password", exact: true }).fill("Passw0rdOK");
    await page.getByRole("textbox", { name: "Confirm password", exact: true }).fill("Passw0rdOK");
    await page.getByRole("button", { name: "Create account" }).click();

    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });
});
