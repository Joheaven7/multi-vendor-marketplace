"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, ClipboardList } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { OrderTimeline } from "@/features/orders/components/order-timeline";
import { PAYMENT_METHOD_LABEL, describePayment, formatDateTime } from "@/features/orders/format";
import { ApiError } from "@/lib/api-client";
import { cn, formatPrice } from "@/lib/utils";
import { useAdminOrder } from "../hooks";
import { AdminActionPanel } from "./admin-action-panel";

function BackLink() {
  return (
    <Link href="/admin/orders" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
      <ArrowLeft className="size-4" aria-hidden />
      Orders
    </Link>
  );
}

export function AdminOrderDetail({ orderId }: { orderId: string }) {
  const highlighted = useSearchParams().get("part");
  const { data: order, isLoading, isError, error, refetch } = useAdminOrder(orderId);

  if (isError) {
    const missing = error instanceof ApiError && error.code === "NOT_FOUND";
    return (
      <div className="space-y-6">
        <BackLink />
        {missing ? (
          <EmptyState
            icon={<ClipboardList />}
            title="Order not found"
            description="This order does not exist."
            action={
              <Link href="/admin/orders" className={buttonVariants()}>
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
          <Skeleton className="h-72 w-full rounded-lg" />
          <Skeleton className="h-72 w-full rounded-lg" />
        </div>
        <Skeleton className="h-72 w-full rounded-lg" />
      </div>
    );
  }

  const address = order.shippingAddress;
  const addressLines = [address.details, address.subcity, address.city, address.region].filter(Boolean).join(", ");

  return (
    <div className="space-y-6">
      <BackLink />

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-3xl text-ink">Order #{order.orderNumber}</h2>
          <p className="mt-1 text-sm text-muted">Placed {formatDateTime(order.placedAt)}</p>
        </div>
        <StatusBadge status={order.status} />
      </header>

      <div className="grid gap-8 lg:grid-cols-[1fr_22rem]">
        <aside className="h-fit space-y-6 lg:col-start-2 lg:row-start-1">
          <section aria-label="Customer" className="rounded-lg border border-line bg-surface p-6 shadow-soft">
            <h3 className="font-display text-lg text-ink">Customer</h3>
            {order.customer ? (
              <div className="mt-3 space-y-0.5 text-sm">
                <p className="text-ink">{order.customer.name}</p>
                <a href={`mailto:${order.customer.email}`} className="text-accent hover:text-accent-hover">
                  {order.customer.email}
                </a>
              </div>
            ) : (
              <p className="mt-3 text-sm text-muted">This account no longer exists.</p>
            )}
            <div className="mt-4 space-y-0.5 border-t border-line pt-3 text-sm text-muted">
              <p className="text-ink">{address.fullName}</p>
              <p>{addressLines}</p>
              <a href={`tel:${address.phone}`} className="text-accent hover:text-accent-hover">
                {address.phone}
              </a>
            </div>
          </section>

          <section aria-label="Payment" className="rounded-lg border border-line bg-surface p-6 shadow-soft">
            <h3 className="font-display text-lg text-ink">Payment</h3>
            {order.payment ? (
              <div className="mt-3 space-y-1 text-sm">
                <p className="text-ink">
                  {PAYMENT_METHOD_LABEL[order.payment.method]} · {describePayment(order.payment)}
                </p>
                <p className="text-muted">{formatPrice(order.payment.amount)}</p>
                <p className="font-mono text-xs text-muted">{order.payment.reference}</p>
                {order.payment.failureReason && <p className="text-danger">{order.payment.failureReason}</p>}
              </div>
            ) : (
              <p className="mt-3 text-sm text-muted">No payment is linked to this order.</p>
            )}
            <dl className="mt-4 space-y-1 border-t border-line pt-3 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-muted">Items</dt>
                <dd className="text-ink">{formatPrice(order.subtotal)}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-muted">Delivery</dt>
                <dd className="text-ink">{formatPrice(order.deliveryTotal)}</dd>
              </div>
              <div className="flex justify-between gap-4 font-medium text-ink">
                <dt>Total</dt>
                <dd>{formatPrice(order.total)}</dd>
              </div>
            </dl>
          </section>
        </aside>

        <div className="space-y-6 lg:col-start-1 lg:row-start-1">
          {order.sellerOrders.map((part) => (
            <section
              key={part.id}
              aria-labelledby={`part-${part.id}`}
              className={cn(
                "overflow-hidden rounded-lg border bg-surface shadow-soft",
                highlighted === part.id ? "border-accent ring-2 ring-accent/30" : "border-line",
              )}
            >
              <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
                <div>
                  <h3 id={`part-${part.id}`} className="text-sm font-medium text-ink">
                    {part.seller.storeName}
                  </h3>
                  <p className="font-mono text-xs text-muted">{part.orderNumber}</p>
                </div>
                <StatusBadge status={part.status} />
              </header>

              <ul className="divide-y divide-line">
                {part.items.map((item) => (
                  <li key={item.id} className="flex items-start justify-between gap-4 px-5 py-3 text-sm">
                    <div className="min-w-0">
                      <p className="font-medium text-ink">{item.productName}</p>
                      {item.optionSummary && <p className="text-muted">{item.optionSummary}</p>}
                      <p className="font-mono text-xs text-muted">{item.sku}</p>
                      <p className="text-muted">
                        {item.quantity} × {formatPrice(item.unitFinalPrice)}
                      </p>
                    </div>
                    <p className="shrink-0 font-medium text-ink">{formatPrice(item.lineTotal)}</p>
                  </li>
                ))}
              </ul>

              <dl className="space-y-1 border-t border-line px-5 py-4 text-sm">
                <div className="flex justify-between gap-4">
                  <dt className="text-muted">Items</dt>
                  <dd className="text-ink">{formatPrice(part.subtotal)}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-muted">Delivery fee (to the seller)</dt>
                  <dd className="text-ink">{formatPrice(part.deliveryFee)}</dd>
                </div>
                <div className="flex justify-between gap-4 font-medium text-ink">
                  <dt>Total for this part</dt>
                  <dd>{formatPrice(part.total)}</dd>
                </div>
                <div className="flex justify-between gap-4 border-t border-line pt-2">
                  <dt className="text-muted">
                    Commission ({part.commission.ratePercent}%
                    {part.commission.status ? `, ${part.commission.status.toLowerCase()}` : ""})
                  </dt>
                  <dd className="text-ink">{formatPrice(part.commission.amount)}</dd>
                </div>
              </dl>

              <div className="border-t border-line px-5 py-5">
                <h4 className="mb-4 text-sm font-medium text-ink">History</h4>
                <OrderTimeline timeline={part.timeline} status={part.status} viewer="admin" />
                {part.cancellationReason && (
                  <p className="mt-4 text-sm text-muted">Reason for cancelling: “{part.cancellationReason}”</p>
                )}
              </div>

              <div className="border-t border-line bg-canvas/50 px-5 py-4">
                <h4 className="mb-3 text-sm font-medium text-ink">Step in</h4>
                <AdminActionPanel order={order} part={part} />
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}