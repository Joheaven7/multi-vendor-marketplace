import { api } from "@/lib/api-client";
import type { PayInput, PayResult, Quote } from "./types";

export const checkoutApi = {
  quote: () => api.get<{ quote: Quote }>("/checkout/quote"),

  /** The idempotency key makes a repeated request return the first result instead of paying twice. */
  pay: (input: PayInput, idempotencyKey: string) =>
    api.post<PayResult>("/checkout", input, {
      headers: { "Idempotency-Key": idempotencyKey },
    }),
};