import type { PaymentMethod } from "../../models/Payment";

/** What a mock payment should do. Real providers ignore this. */
export const SIMULATED_OUTCOMES = ["success", "failed", "pending"] as const;
export type SimulatedOutcome = (typeof SIMULATED_OUTCOMES)[number];

export type ChargeRequest = {
  /** Our reference for this payment. */
  reference: string;
  /** Whole ETB. */
  amount: number;
  currency: "ETB";
  method: PaymentMethod;
  customer: { id: string; name: string; email: string };
  simulate?: SimulatedOutcome;
};

export type ChargeResult = {
  status: "SUCCESSFUL" | "FAILED" | "PENDING";
  providerReference: string;
  failureReason?: string;
};

/**
 * The marketplace never talks to a payment company directly. To add Telebirr, Chapa or any
 * other provider, implement this interface and register it in `payments/index.ts`.
 */
export interface PaymentProvider {
  readonly name: string;
  charge(request: ChargeRequest): Promise<ChargeResult>;
}