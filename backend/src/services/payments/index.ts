import { env } from "../../config/env";
import { MockPaymentProvider } from "./mock.provider";
import type { PaymentProvider } from "./payment-provider";

export type { ChargeRequest, ChargeResult, PaymentProvider, SimulatedOutcome } from "./payment-provider";
export { SIMULATED_OUTCOMES } from "./payment-provider";

let current: PaymentProvider | undefined;

export function getPaymentProvider(): PaymentProvider {
  current ??= new MockPaymentProvider();
  return current;
}

/** Replaces the provider (used by tests). Pass undefined to go back to the default. */
export function setPaymentProvider(provider: PaymentProvider | undefined): void {
  current = provider;
}

/** Whether the checkout page may choose the outcome of a mock payment. */
export function isSimulationAllowed(): boolean {
  return env.ALLOW_PAYMENT_SIMULATION
    ? env.ALLOW_PAYMENT_SIMULATION === "true"
    : env.NODE_ENV !== "production";
}