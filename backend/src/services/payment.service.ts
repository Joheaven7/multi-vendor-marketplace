import { createHash, randomBytes } from "crypto";
import type { ClientSession, HydratedDocument } from "mongoose";
import { Payment, type IPayment, type PaymentMethod, type PaymentStatus } from "../models/Payment";
import { logger } from "../utils/logger";
import { getPaymentProvider, type ChargeResult, type SimulatedOutcome } from "./payments";

export type PaymentDTO = {
  id: string;
  reference: string;
  status: PaymentStatus;
  method: PaymentMethod;
  amount: number;
  currency: "ETB";
  failureReason?: string;
  createdAt: Date;
};

export function toPaymentDTO(payment: HydratedDocument<IPayment>): PaymentDTO {
  return {
    id: payment.id,
    reference: payment.reference,
    status: payment.status,
    method: payment.method,
    amount: payment.amount,
    currency: payment.currency,
    failureReason: payment.failureReason,
    createdAt: payment.createdAt,
  };
}

/** Identifies "what was asked for", so one idempotency key cannot be reused for something else. */
export function fingerprintOf(addressId: string, method: PaymentMethod, expectedTotal: number): string {
  return createHash("sha256").update(`${addressId}|${method}|${expectedTotal}`).digest("hex");
}

type ClaimInput = {
  userId: string;
  addressId: string;
  amount: number;
  method: PaymentMethod;
  idempotencyKey: string;
  requestFingerprint: string;
};

/**
 * Records the payment as PROCESSING inside the order transaction. The unique index on
 * (user, idempotencyKey) means that only one of two simultaneous requests can create it;
 * the other gets a duplicate-key error, which the caller handles.
 */
export async function claimPayment(input: ClaimInput, session: ClientSession) {
  const [payment] = await Payment.create(
    [
      {
        user: input.userId,
        address: input.addressId,
        amount: input.amount,
        currency: "ETB",
        method: input.method,
        provider: getPaymentProvider().name,
        status: "PROCESSING",
        reference: `PAY-${randomBytes(5).toString("hex").toUpperCase()}`,
        idempotencyKey: input.idempotencyKey,
        requestFingerprint: input.requestFingerprint,
      },
    ],
    { session },
  );
  return payment;
}

type ChargeInput = {
  reference: string;
  amount: number;
  method: PaymentMethod;
  customer: { id: string; name: string; email: string };
  simulate?: SimulatedOutcome;
};

/** Asks the provider to charge. A provider error becomes a FAILED result, never an exception. */
export async function chargeProvider(input: ChargeInput): Promise<ChargeResult> {
  try {
    return await getPaymentProvider().charge({
      reference: input.reference,
      amount: input.amount,
      currency: "ETB",
      method: input.method,
      customer: input.customer,
      simulate: input.simulate,
    });
  } catch (error) {
    logger.error({ error, reference: input.reference }, "Payment provider failed");
    return {
      status: "FAILED",
      providerReference: "",
      failureReason: "The payment provider is unavailable. Please try again.",
    };
  }
}

/** Stores what the provider answered. Runs in the same transaction as the order's status change. */
export async function recordPaymentResult(
  payment: HydratedDocument<IPayment>,
  result: ChargeResult,
  session: ClientSession,
) {
  payment.status = result.status;
  payment.providerReference = result.providerReference || undefined;
  payment.failureReason = result.failureReason;
  await payment.save({ session });
}