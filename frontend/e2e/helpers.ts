import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, type Page } from "@playwright/test";

export const DEMO_PASSWORD = "Demo1234!";
export const DEMO_CUSTOMER_EMAIL = "customer.demo@example.com";
export const DEMO_SELLER_ABEBE_EMAIL = "seller.abebe@example.com";

export function getAdminCredentials(): { email: string; password: string } | null {
  if (process.env.E2E_ADMIN_EMAIL && process.env.E2E_ADMIN_PASSWORD) {
    return { email: process.env.E2E_ADMIN_EMAIL, password: process.env.E2E_ADMIN_PASSWORD };
  }

  const candidates = [
    path.resolve(process.cwd(), "../backend/.env"),
    path.resolve(process.cwd(), "backend/.env"),
  ];
  const envPath = candidates.find((p) => existsSync(p));
  if (!envPath) return null;

  const raw = readFileSync(envPath, "utf8");
  const parsed: Record<string, string> = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed
      .slice(eq + 1)
      .trim()
      .replace(/^["']|["']$/g, "");
    if (val) parsed[key] = val;
  }

  const email = parsed.ADMIN_EMAIL;
  const password = parsed.ADMIN_PASSWORD;
  if (!email || !password) return null;
  return { email, password };
}

export async function signIn(page: Page, email: string, password = DEMO_PASSWORD) {
  await page.goto("/login");
  await page.getByLabel(/^Email/).fill(email);
  await page.getByRole("textbox", { name: "Password", exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

export async function clearCart(page: Page) {
  await page.goto("/cart");
  const emptyHeading = page.getByRole("heading", { name: "Your cart is empty" });
  const clearBtn = page.getByRole("button", { name: "Clear cart" });
  await expect(emptyHeading.or(clearBtn)).toBeVisible();
  if (await clearBtn.isVisible()) {
    await clearBtn.click();
    await page.getByRole("dialog").getByRole("button", { name: "Empty cart" }).click();
    await expect(emptyHeading).toBeVisible();
  }
}

export async function addEarbudsToCart(page: Page) {
  await page.goto("/product/zenith-wireless-earbuds");
  await expect(page.getByRole("heading", { name: "Zenith Wireless Earbuds" })).toBeVisible();
  await page.getByRole("button", { name: "Add to cart" }).click();
  await expect(page.getByText("Added to cart").first()).toBeVisible();
}

export async function ensureAddressSelected(page: Page) {
  const radioGroup = page.getByRole("radiogroup", { name: "Delivery address" });
  const noAddressesMsg = page.getByText("You have no saved addresses yet.");
  await expect(radioGroup.or(noAddressesMsg)).toBeVisible();

  const existingAddress = radioGroup.getByRole("radio").first();
  if ((await existingAddress.count()) > 0) {
    await existingAddress.click();
    return;
  }

  await page.getByRole("button", { name: "Add a new address" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/^Recipient's full name/).fill("Hanna Bekele");
  await dialog.getByLabel(/^Phone/).fill("0911223344");
  await dialog.getByLabel(/^Region/).selectOption("Addis Ababa");
  await dialog.getByLabel(/^City/).fill("Addis Ababa");
  await dialog.getByRole("button", { name: "Save address" }).click();
  await expect(dialog).toBeHidden();
}

/** Parses an ETB price string like "1,234 ETB" into a number. */
export function parseEtb(text: string): number {
  const digits = text.replace(/[^\d]/g, "");
  return digits ? Number(digits) : 0;
}
