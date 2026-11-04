import { createHash, randomBytes } from "crypto";
import type { HydratedDocument } from "mongoose";
import {
  Payment,
  type IPayment,
  type PaymentMethod,
  type PaymentStatus,
} from "../models/Payment";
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
 * Records the payment as PROCESSING before anything is charged. The unique index on
 * (user, idempotencyKey) means that only one of two simultaneous requests can create it;
 * the other gets a duplicate-key error, which the caller handles.
 */
export async function claimPayment(input: ClaimInput) {
  return Payment.create({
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
  });
}

/** Asks the provider to charge, then stores the result. A provider error becomes a FAILED payment. */
export async function settlePayment(
  payment: HydratedDocument<IPayment>,
  customer: { id: string; name: string; email: string },
  simulate?: SimulatedOutcome,
) {
  let result: ChargeResult;

  try {
    result = await getPaymentProvider().charge({
      reference: payment.reference,
      amount: payment.amount,
      currency: payment.currency,
      method: payment.method,
      customer,
      simulate,
    });
  } catch (error) {
    logger.error({ error, paymentId: payment.id }, "Payment provider failed");
    result = {
      status: "FAILED",
      providerReference: "",
      failureReason: "The payment provider is unavailable. Please try again.",
    };
  }

  payment.status = result.status;
  payment.providerReference = result.providerReference || undefined;
  payment.failureReason = result.failureReason;
  await payment.save();

  return payment;
}