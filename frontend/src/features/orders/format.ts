import type { PaymentMethod, PaymentStatus } from "@/features/checkout/types";

const dateTime = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

const dateOnly = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

/** "12 Nov 2026, 14:05" */
export const formatDateTime = (value: string | Date) => dateTime.format(new Date(value));

/** "12 Nov 2026" */
export const formatDate = (value: string | Date) => dateOnly.format(new Date(value));

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  MOCK_CARD: "Card (demo)",
  CASH_ON_DELIVERY: "Cash on delivery",
};

/** What the customer should read about their payment. */
export function describePayment(payment: { method: PaymentMethod; status: PaymentStatus }): string {
  if (payment.status === "SUCCESSFUL") return "Paid";
  if (payment.method === "CASH_ON_DELIVERY") return "Pay on delivery";
  if (payment.status === "FAILED") return "Failed";
  return "Pending";
}