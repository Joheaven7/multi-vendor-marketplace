import { PAYMENT_METHODS, Payment, type PaymentMethod } from "../models/Payment";
import type { CheckoutInput } from "../validators/checkout.validator";
import { AppError } from "../utils/AppError";
import { listAddresses, type AddressDTO } from "./address.service";
import { loadCartView, type CartDTO } from "./cart.service";
import { buildOrderSummary, completeCheckout, placeOrder, type OrderSummaryDTO } from "./orders/order.service";
import { ensureOrderCounter } from "./orders/order-number";
import { chargeProvider, fingerprintOf, toPaymentDTO, type PaymentDTO } from "./payment.service";
import { isSimulationAllowed } from "./payments";
import { getSettings } from "./settings.service";

export const PAYMENT_METHOD_OPTIONS: { id: PaymentMethod; label: string; description: string }[] = [
  {
    id: "MOCK_CARD",
    label: "Card (demo)",
    description: "A simulated card payment for this demo. No real money moves.",
  },
  {
    id: "CASH_ON_DELIVERY",
    label: "Cash on delivery",
    description: "Pay in cash when your order arrives.",
  },
];

/* ---------------------------------- quote --------------------------------- */

export type QuoteDTO = {
  cart: CartDTO;
  addresses: AddressDTO[];
  /** The address the quote is for: the one asked for, otherwise the default. */
  address: AddressDTO | null;
  /** True when there is a payable cart and a delivery address. */
  canPay: boolean;
  total: number;
  paymentMethods: typeof PAYMENT_METHOD_OPTIONS;
  /** Whether the checkout page may offer the "simulate outcome" selector. */
  allowSimulation: boolean;
};

export async function getQuote(userId: string, addressId?: string): Promise<QuoteDTO> {
  const [cart, addresses] = await Promise.all([loadCartView(userId), listAddresses(userId)]);

  let address: AddressDTO | null;
  if (addressId) {
    address = addresses.find((a) => a.id === addressId) ?? null;
    if (!address) throw AppError.notFound("Address not found");
  } else {
    address = addresses.find((a) => a.isDefault) ?? addresses[0] ?? null;
  }

  return {
    cart,
    addresses,
    address,
    canPay: cart.canCheckout && address !== null,
    total: cart.total,
    paymentMethods: PAYMENT_METHOD_OPTIONS,
    allowSimulation: isSimulationAllowed(),
  };
}

/* -------------------------------- checkout -------------------------------- */

const KEY_PATTERN = /^[A-Za-z0-9_-]{8,100}$/;

function parseIdempotencyKey(key: string | undefined): string {
  if (!key || !KEY_PATTERN.test(key)) {
    throw new AppError(
      400,
      "IDEMPOTENCY_KEY_REQUIRED",
      "Send an Idempotency-Key header (8 to 100 letters, numbers, - or _).",
    );
  }
  return key;
}

export type CheckoutResult = {
  payment: PaymentDTO;
  /** The order that was placed. Null when the payment failed (no order is kept). */
  order: OrderSummaryDTO | null;
  replayed: boolean;
};

/** If this key was already used, return the original result instead of charging again. */
async function findReplay(userId: string, key: string, fingerprint: string): Promise<CheckoutResult | null> {
  const existing = await Payment.findOne({ user: userId, idempotencyKey: key });
  if (!existing) return null;

  if (existing.requestFingerprint !== fingerprint) {
    throw new AppError(422, "IDEMPOTENCY_KEY_REUSED", "This request key was already used for a different payment.");
  }
  if (existing.status === "PROCESSING") {
    throw new AppError(409, "PAYMENT_IN_PROGRESS", "This payment is still being processed.");
  }

  const order = existing.status !== "FAILED" && existing.order ? await buildOrderSummary(existing.order) : null;
  return { payment: toPaymentDTO(existing), order, replayed: true };
}

/**
 * Pays for the whole cart. The server recalculates everything: the browser only says what it
 * saw (`expectedTotal`) so that a changed price is refused instead of silently charged.
 *
 *   A  place the order and reserve the stock (one transaction)
 *   -  charge the provider (outside any transaction)
 *   B  apply the result: confirm, keep pending, or fail and give the stock back
 */
export async function checkout(
  customer: { id: string; name: string; email: string },
  input: CheckoutInput,
  rawKey: string | undefined,
): Promise<CheckoutResult> {
  const key = parseIdempotencyKey(rawKey);
  const fingerprint = fingerprintOf(input.addressId, input.method, input.expectedTotal);

  const replay = await findReplay(customer.id, key, fingerprint);
  if (replay) return replay;

  // Loaded before the transaction starts: creating these inside it could clash with another request.
  await ensureOrderCounter();
  const settings = await getSettings();

  let placed;
  try {
    placed = await placeOrder({
      customer,
      addressId: input.addressId,
      method: input.method,
      expectedTotal: input.expectedTotal,
      idempotencyKey: key,
      requestFingerprint: fingerprint,
      settings,
    });
  } catch (error) {
    // Another request with the same key got there first.
    if ((error as { code?: number }).code === 11000) {
      const raced = await findReplay(customer.id, key, fingerprint);
      if (raced) return raced;
    }
    throw error;
  }

  const simulate = isSimulationAllowed() ? input.simulate : undefined;
  const result = await chargeProvider({
    reference: placed.reference,
    amount: placed.amount,
    method: input.method,
    customer,
    simulate,
  });

  await completeCheckout({
    paymentId: placed.paymentId,
    orderId: placed.orderId,
    userId: customer.id,
    result,
  });

  const payment = await Payment.findById(placed.paymentId);
  if (!payment) throw AppError.notFound("Payment not found");

  return {
    payment: toPaymentDTO(payment),
    order: payment.status === "FAILED" ? null : await buildOrderSummary(placed.orderId),
    replayed: false,
  };
}

export { PAYMENT_METHODS };