"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, ClipboardList, ImageIcon, Phone } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { PAYMENT_METHOD_LABEL, formatDateTime } from "@/features/orders/format";
import { OrderTimeline } from "@/features/orders/components/order-timeline";
import { ApiError } from "@/lib/api-client";
import { formatPrice } from "@/lib/utils";
import { isStoreInactive, useSellerOrder } from "../hooks";
import { OrderActionPanel } from "./order-action-panel";

function BackLink() {
  return (
    <Link href="/seller/orders" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
      <ArrowLeft className="size-4" aria-hidden />
      Orders
    </Link>
  );
}

const COMMISSION_NOTE = {
  PENDING: "Becomes final when the order is delivered.",
  EARNED: "Final: the order was delivered.",
  CANCELLED: "Cancelled together with the order.",
} as const;

export function SellerOrderDetail({ id }: { id: string }) {
  const { data: order, isLoading, isError, error, refetch } = useSellerOrder(id);

  if (isStoreInactive(error)) {
    return (
      <EmptyState
        icon={<ClipboardList />}
        title="Your store is not active"
        description="You cannot process orders while your store is suspended or waiting for approval."
      />
    );
  }

  if (isError) {
    const missing = error instanceof ApiError && error.code === "NOT_FOUND";
    return (
      <div className="space-y-6">
        <BackLink />
        {missing ? (
          <EmptyState
            icon={<ClipboardList />}
            title="Order not found"
            description="This order does not exist, or it belongs to another store."
            action={
              <Link href="/seller/orders" className={buttonVariants()}>
                Go to orders
              </Link>
            }
          />
        ) : (
          <ErrorState title="Unable to load this order" onRetry={() => refetch()} />
        )}
      </div>
    );
  }

  if (isLoading || !order) {
    return (
      <div className="grid gap-8 lg:grid-cols-[1fr_22rem]" role="status" aria-label="Loading the order">
        <div className="space-y-6">
          <Skeleton className="h-64 w-full rounded-lg" />
          <Skeleton className="h-64 w-full rounded-lg" />
        </div>
        <Skeleton className="h-72 w-full rounded-lg" />
      </div>
    );
  }

  const { recipient, amounts, payment } = order;
  const addressLines = [recipient.details, recipient.subcity, recipient.city, recipient.region]
    .filter(Boolean)
    .join(", ");

  return (
    <div className="space-y-6">
      <BackLink />

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-3xl text-ink">Order {order.orderNumber}</h2>
          <p className="mt-1 text-sm text-muted">Placed {formatDateTime(order.placedAt)}</p>
        </div>
        <StatusBadge status={order.status} />
      </header>

      {payment.cashToCollect > 0 && (
        <Alert variant="warning">
          <strong>Cash on delivery.</strong> Collect {formatPrice(payment.cashToCollect)} from the customer when you
          deliver.
          {order.status === "PENDING" && " Confirm the order first."}
        </Alert>
      )}

      <div className="grid gap-8 lg:grid-cols-[1fr_22rem]">
        {/* Actions come first in the page so they are the first thing seen on a phone. */}
        <aside className="h-fit space-y-6 lg:col-start-2 lg:row-start-1 lg:sticky lg:top-24">
          <OrderActionPanel order={order} />

          <section aria-label="Delivery" className="rounded-lg border border-line bg-surface p-6 shadow-soft">
            <h2 className="font-display text-lg text-ink">Deliver to</h2>
            <div className="mt-3 space-y-0.5 text-sm text-muted">
              <p className="text-ink">{recipient.fullName}</p>
              <p>{addressLines}</p>
              <a
                href={`tel:${recipient.phone}`}
                className="mt-1 inline-flex items-center gap-1.5 text-accent hover:text-accent-hover"
              >
                <Phone className="size-3.5" aria-hidden />
                {recipient.phone}
              </a>
            </div>
            <p className="mt-4 border-t border-line pt-3 text-xs text-muted">
              Payment: {PAYMENT_METHOD_LABEL[payment.method]}
            </p>
          </section>

          <section aria-label="Your earnings" className="rounded-lg border border-line bg-surface p-6 shadow-soft">
            <h2 className="font-display text-lg text-ink">Your earnings</h2>
            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-muted">Items</dt>
                <dd className="text-ink">{formatPrice(amounts.subtotal)}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-muted">Delivery fee</dt>
                <dd className="text-ink">{formatPrice(amounts.deliveryFee)}</dd>
              </div>
              <div className="flex justify-between gap-4 border-t border-line pt-2">
                <dt className="text-muted">Customer pays</dt>
                <dd className="text-ink">{formatPrice(amounts.total)}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-muted">Marketplace commission ({amounts.commissionRatePercent}%)</dt>
                <dd className="text-ink">−{formatPrice(amounts.commissionAmount)}</dd>
              </div>
              <div className="flex justify-between gap-4 border-t border-line pt-3 text-base font-medium text-ink">
                <dt>You earn</dt>
                <dd>{formatPrice(amounts.youEarn)}</dd>
              </div>
            </dl>
            {amounts.commissionStatus && (
              <p className="mt-3 text-xs text-muted">{COMMISSION_NOTE[amounts.commissionStatus]}</p>
            )}
          </section>
        </aside>

        <div className="space-y-6 lg:col-start-1 lg:row-start-1">
          <section aria-label="Items" className="overflow-hidden rounded-lg border border-line bg-surface shadow-soft">
            <h2 className="border-b border-line px-5 py-4 font-display text-lg text-ink">Items to pack</h2>
            <ul className="divide-y divide-line">
              {order.items.map((item) => (
                <li key={item.id} className="flex gap-4 px-5 py-4">
                  <span className="relative block size-16 shrink-0 overflow-hidden rounded-md border border-line bg-canvas">
                    {item.image ? (
                      <Image src={item.image} alt="" fill sizes="64px" className="object-cover" />
                    ) : (
                      <span className="flex size-full items-center justify-center text-subtle" aria-hidden>
                        <ImageIcon className="size-5" />
                      </span>
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-ink">{item.productName}</p>
                    {item.optionSummary && <p className="text-sm text-muted">{item.optionSummary}</p>}
                    {item.sku && <p className="font-mono text-xs text-muted">{item.sku}</p>}
                    <p className="text-sm text-muted">
                      {item.quantity} × {formatPrice(item.unitFinalPrice)}
                    </p>
                  </div>
                  <p className="shrink-0 text-sm font-medium text-ink">{formatPrice(item.lineTotal)}</p>
                </li>
              ))}
            </ul>
          </section>

          <section aria-label="History" className="rounded-lg border border-line bg-surface p-6 shadow-soft">
            <h2 className="mb-4 font-display text-lg text-ink">History</h2>
            <OrderTimeline timeline={order.timeline} status={order.status} viewer="seller" />
            {order.cancellationReason && (
              <p className="mt-4 text-sm text-muted">Reason from the customer: “{order.cancellationReason}”</p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}