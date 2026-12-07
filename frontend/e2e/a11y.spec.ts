import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { DEMO_CUSTOMER_EMAIL, addEarbudsToCart, signIn } from "./helpers";

const PUBLIC_ROUTES = [
  "/",
  "/shop",
  "/product/zenith-wireless-earbuds",
  "/cart",
  "/login",
  "/register",
];

test.describe("Accessibility smoke tests", () => {
  for (const route of PUBLIC_ROUTES) {
    test(`${route} has no serious or critical axe violations`, async ({ page }) => {
      await page.goto(route);
      await page.waitForLoadState("networkidle");

      const results = await new AxeBuilder({ page }).analyze();
      const seriousOrCritical = results.violations.filter(
        (v) => v.impact === "serious" || v.impact === "critical",
      );

      expect(seriousOrCritical, `Axe violations on ${route}`).toEqual([]);
    });
  }

  test("/checkout has no serious or critical axe violations", async ({ page }) => {
    await signIn(page, DEMO_CUSTOMER_EMAIL);
    await addEarbudsToCart(page);
    await page.goto("/checkout");
    await expect(page.getByRole("heading", { name: "Checkout" })).toBeVisible();

    const results = await new AxeBuilder({ page }).analyze();
    const seriousOrCritical = results.violations.filter(
      (v) => v.impact === "serious" || v.impact === "critical",
    );

    expect(seriousOrCritical, "Axe violations on /checkout").toEqual([]);
  });
});
