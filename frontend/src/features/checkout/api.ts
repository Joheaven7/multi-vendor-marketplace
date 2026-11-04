import { api } from "@/lib/api-client";
import type { Payment, PayInput, Quote } from "./types";

export const checkoutApi = {
  quote: () => api.get<{ quote: Quote }>("/checkout/quote"),

  /** The idempotency key makes a repeated request return the first result instead of paying twice. */
  pay: (input: PayInput, idempotencyKey: string) =>
    api.post<{ payment: Payment; replayed: boolean }>("/checkout", input, {
      headers: { "Idempotency-Key": idempotencyKey },
    }),
};