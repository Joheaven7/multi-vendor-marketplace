import { expect, test } from "@playwright/test";
import {
  DEMO_CUSTOMER_EMAIL,
  addEarbudsToCart,
  clearCart,
  ensureAddressSelected,
  getAdminCredentials,
  signIn,
} from "./helpers";

test.describe("Admin order intervention and user management", () => {
  test("admin cancels a seller order with a reason and customer sees it", async ({ browser }) => {
    const adminCreds = getAdminCredentials();
    test.skip(!adminCreds, "ADMIN_EMAIL and ADMIN_PASSWORD are required in backend/.env");

    // 1. Customer places a Cash-on-Delivery order.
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
    const heading = await customerPage.getByRole("heading", { name: /^Order #\d+/ }).textContent();
    const orderNumber = heading?.match(/#(\d+)/)?.[1];
    expect(orderNumber).toBeTruthy();

    // 2. Admin signs in, locates the order, and cancels it with a reason.
    const adminContext = await browser.newContext();
    const adminPage = await adminContext.newPage();
    await signIn(adminPage, adminCreds!.email, adminCreds!.password);

    // Quick smoke check of 8.2b /admin/users screen.
    await adminPage.goto("/admin/users");
    await expect(adminPage.getByRole("heading", { name: "Users" })).toBeVisible();
    await expect(adminPage.getByText(DEMO_CUSTOMER_EMAIL)).toBeVisible();

    await adminPage.goto("/admin/orders");
    await adminPage.getByLabel("Search by order number").fill(orderNumber!);
    await adminPage.getByRole("link", { name: new RegExp(`${orderNumber}-A`) }).first().click();

    const reason = "Out of stock at warehouse — E2E intervention";
    await adminPage.getByRole("button", { name: "Cancel this part" }).first().click();
    const dialog = adminPage.getByRole("dialog");
    await dialog.getByLabel("Reason (required)").fill(reason);
    await dialog.getByRole("button", { name: "Cancel this part" }).click();

    await expect(adminPage.getByText(`Reason for cancelling: “${reason}”`)).toBeVisible();
    await adminContext.close();

    // 3. Customer opens the order and sees the cancellation reason.
    await customerPage.goto("/dashboard/orders");
    await customerPage.getByRole("link", { name: `Order #${orderNumber}` }).click();
    await expect(customerPage.getByText(reason).first()).toBeVisible();
    await customerContext.close();
  });
});
