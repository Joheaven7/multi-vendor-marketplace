import Link from "next/link";
import { CircleCheck, CircleX, Clock } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn, formatPrice } from "@/lib/utils";
import type { Payment } from "../types";

type PaymentResultProps = {
  payment: Payment;
  /** Go back to the form and try again (with a new payment key). */
  onRetry: () => void;
};

const tones = {
  success: "border-success/25 bg-success-soft/60 [&_.icon]:bg-success-soft [&_.icon]:text-success",
  pending: "border-warning/25 bg-warning-soft/60 [&_.icon]:bg-warning-soft [&_.icon]:text-warning",
  failed: "border-danger/25 bg-danger-soft/60 [&_.icon]:bg-danger-soft [&_.icon]:text-danger",
} as const;

function describe(payment: Payment) {
  if (payment.status === "SUCCESSFUL") {
    return {
      tone: "success" as const,
      icon: <CircleCheck />,
      title: "Payment received",
      text: `Your demo payment of ${formatPrice(payment.amount)} went through.`,
    };
  }
  if (payment.status === "FAILED") {
    return {
      tone: "failed" as const,
      icon: <CircleX />,
      title: "Payment failed",
      text: payment.failureReason ?? "The payment could not be completed.",
    };
  }
  if (payment.method === "CASH_ON_DELIVERY") {
    return {
      tone: "pending" as const,
      icon: <Clock />,
      title: "You will pay on delivery",
      text: `Keep ${formatPrice(payment.amount)} in cash ready when your order arrives.`,
    };
  }
  return {
    tone: "pending" as const,
    icon: <Clock />,
    title: "Payment pending",
    text: "We are waiting for the payment to be confirmed. This usually takes a moment.",
  };
}

export function PaymentResult({ payment, onRetry }: PaymentResultProps) {
  const view = describe(payment);
  const failed = payment.status === "FAILED";

  return (
    <div className={cn("rounded-lg border p-6 sm:p-10", tones[view.tone])} role="status">
      <div className="icon flex size-12 items-center justify-center rounded-full [&>svg]:size-6">{view.icon}</div>
      <h2 className="mt-5 font-display text-3xl text-ink">{view.title}</h2>
      <p className="mt-2 max-w-xl text-muted">{view.text}</p>

      <dl className="mt-6 inline-grid gap-x-8 gap-y-1 text-sm sm:grid-cols-2">
        <dt className="text-muted">Reference</dt>
        <dd className="font-mono text-ink">{payment.reference}</dd>
        <dt className="text-muted">Amount</dt>
        <dd className="text-ink">{formatPrice(payment.amount)}</dd>
      </dl>

      {/* PHASE 6: delete this block when payments create orders and clear the cart. */}
      {!failed && (
        <Alert variant="info" className="mt-6 max-w-xl">
          Orders are created in the next build phase, so your cart still contains these items.
        </Alert>
      )}

      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        {failed ? (
          <Button size="lg" onClick={onRetry}>
            Try again
          </Button>
        ) : (
          <Link href="/shop" className={buttonVariants({ size: "lg" })}>
            Continue shopping
          </Link>
        )}
        <Link href="/cart" className={buttonVariants({ variant: "outline", size: "lg" })}>
          Back to cart
        </Link>
      </div>
    </div>
  );
}