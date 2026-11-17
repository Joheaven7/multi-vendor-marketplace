import Link from "next/link";
import { CircleCheck, CircleX, Clock } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { cn, formatPrice } from "@/lib/utils";
import type { OrderSummary, Payment } from "../types";

type PaymentResultProps = {
  payment: Payment;
  /** The placed order. Null when the payment failed. */
  order: OrderSummary | null;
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
      title: "Order placed",
      text: `Thank you! Your demo payment of ${formatPrice(payment.amount)} was received.`,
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
      title: "Order placed: pay on delivery",
      text: `Keep ${formatPrice(payment.amount)} in cash ready when your order arrives.`,
    };
  }
  return {
    tone: "pending" as const,
    icon: <Clock />,
    title: "Order placed: payment pending",
    text: "We are waiting for the payment to be confirmed. Your items are reserved for you meanwhile.",
  };
}

export function PaymentResult({ payment, order, onRetry }: PaymentResultProps) {
  const view = describe(payment);
  const failed = payment.status === "FAILED";

  return (
    <div className={cn("rounded-lg border p-6 sm:p-10", tones[view.tone])} role="status">
      <div className="icon flex size-12 items-center justify-center rounded-full [&>svg]:size-6">{view.icon}</div>
      <h2 className="mt-5 font-display text-3xl text-ink">{view.title}</h2>
      <p className="mt-2 max-w-xl text-muted">{view.text}</p>

      {order && (
        <section className="mt-8 rounded-lg border border-line bg-surface p-5" aria-labelledby="order-heading">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 id="order-heading" className="font-display text-xl text-ink">
              Order #{order.orderNumber}
            </h3>
            <p className="text-sm text-muted">Total {formatPrice(order.total)}</p>
          </div>

          <ul className="mt-4 divide-y divide-line">
            {order.sellerOrders.map((sellerOrder) => (
              <li key={sellerOrder.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-ink">{sellerOrder.storeName}</p>
                  <p className="font-mono text-xs text-muted">{sellerOrder.orderNumber}</p>
                </div>
                <div className="flex items-center gap-3">
                  <StatusBadge status={sellerOrder.status} />
                  <span className="text-sm text-ink">{formatPrice(sellerOrder.total)}</span>
                </div>
              </li>
            ))}
          </ul>

          {order.sellerOrders.length > 1 && (
            <p className="mt-3 text-sm text-muted">
              Each seller ships their own items, so your order may arrive in separate parcels on different days.
            </p>
          )}
        </section>
      )}

      <dl className="mt-6 inline-grid gap-x-8 gap-y-1 text-sm sm:grid-cols-2">
        <dt className="text-muted">Payment reference</dt>
        <dd className="font-mono text-ink">{payment.reference}</dd>
        <dt className="text-muted">Amount</dt>
        <dd className="text-ink">{formatPrice(payment.amount)}</dd>
      </dl>

      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        {failed ? (
          <>
            <Button size="lg" onClick={onRetry}>
              Try again
            </Button>
            <Link href="/cart" className={buttonVariants({ variant: "outline", size: "lg" })}>
              Back to cart
            </Link>
          </>
        ) : (
          <>
            {order && (
              <Link href={`/dashboard/orders/${order.id}`} className={buttonVariants({ size: "lg" })}>
                View order
              </Link>
            )}
            <Link
              href="/shop"
              className={buttonVariants({ variant: order ? "outline" : "primary", size: "lg" })}
            >
              Continue shopping
            </Link>
          </>
        )}
      </div>
    </div>
  );
}