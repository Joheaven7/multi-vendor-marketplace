import { randomBytes } from "crypto";
import type { ChargeRequest, ChargeResult, PaymentProvider } from "./payment-provider";

/** A pretend provider for the demo. No money ever moves. */
export class MockPaymentProvider implements PaymentProvider {
  readonly name = "mock";

  async charge(request: ChargeRequest): Promise<ChargeResult> {
    const providerReference = `MOCKTX-${randomBytes(6).toString("hex").toUpperCase()}`;

    // Cash is collected on delivery, so the payment stays pending whatever else is asked.
    if (request.method === "CASH_ON_DELIVERY") return { status: "PENDING", providerReference };

    switch (request.simulate ?? "success") {
      case "failed":
        return { status: "FAILED", providerReference, failureReason: "The card was declined (simulated)." };
      case "pending":
        return { status: "PENDING", providerReference };
      default:
        return { status: "SUCCESSFUL", providerReference };
    }
  }
}