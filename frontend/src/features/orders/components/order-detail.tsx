"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, ImageIcon, PackageOpen } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { useCurrentUser } from "@/features/auth/hooks";
import { ApiError } from "@/lib/api-client";
import { formatPrice } from "@/lib/utils";
import { PAYMENT_METHOD_LABEL, describePayment, formatDateTime } from "../format";
import { useOrder } from "../hooks";
import type { CustomerOrder, CustomerSellerOrder } from "../types";
import { CancelOrderDialog } from "./cancel-order-dialog";
import { OrderTimeline } from "./order-timeline";

function SellerOrderCard({
  order,
  sellerOrder,
  onCancel,
}: {
  order: CustomerOrder;
  sellerOrder: CustomerSellerOrder;
  onCancel: () => void;
}) {
  const paidAndCancelled = sellerOrder.status === "CANCELLED" && order.payment?.status === "SUCCESSFUL";

  return (
    <section
      aria-labelledby={`seller-order-${sellerOrder.id}`}
      className="overflow-hidden rounded-lg border border-line bg-surface shadow-soft"
    >
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
        <div>
          <h2 id={`seller-order-${sellerOrder.id}`} className="text-sm font-medium text-ink">
            Sold by{" "}
            {sellerOrder.store.slug ? (
              <Link href={`/store/${sellerOrder.store.slug}`} className="hover:text-accent">
                {sellerOrder.store.name}
              </Link>
            ) : (
              sellerOrder.store.name
            )}
          </h2>
          <p className="font-mono text-xs text-muted">{sellerOrder.orderNumber}</p>
        </div>
        <StatusBadge status={sellerOrder.status} />
      </header>

      <ul className="divide-y divide-line">
        {sellerOrder.items.map((item) => (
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
              <Link href={`/product/${item.productSlug}`} className="text-sm font-medium text-ink hover:text-accent">
                {item.productName}
              </Link>
              {item.optionSummary && <p className="text-sm text-muted">{item.optionSummary}</p>}
              <p className="text-sm text-muted">
                {item.quantity} × {formatPrice(item.unitFinalPrice)}
              </p>
              {sellerOrder.status === "DELIVERED" && (
                <Link
                  href={`/product/${item.productSlug}#reviews`}
                  className="mt-1 inline-block text-sm font-medium text-accent hover:text-accent-hover"
                >
                  Review this product
                </Link>
              )}
            </div>
            <p className="shrink-0 text-sm font-medium text-ink">{formatPrice(item.lineTotal)}</p>
          </li>
        ))}
      </ul>

      <dl className="space-y-1 border-t border-line px-5 py-4 text-sm">
        <div className="flex justify-between gap-4">
          <dt className="text-muted">Items</dt>
          <dd className="text-ink">{formatPrice(sellerOrder.subtotal)}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-muted">Delivery</dt>
          <dd className="text-ink">{formatPrice(sellerOrder.deliveryFee)}</dd>
        </div>
        <div className="flex justify-between gap-4 font-medium text-ink">
          <dt>Total</dt>
          <dd>{formatPrice(sellerOrder.total)}</dd>
        </div>
      </dl>

      <div className="border-t border-line px-5 py-5">
        <h3 className="mb-4 text-sm font-medium text-ink">Tracking</h3>
        <OrderTimeline timeline={sellerOrder.timeline} status={sellerOrder.status} />

        {sellerOrder.cancellationReason && (
          <p className="mt-4 text-sm text-muted">Reason you gave: “{sellerOrder.cancellationReason}”</p>
        )}
        {paidAndCancelled && (
          <Alert variant="info" className="mt-4">
            This demo does not refund payments automatically, so no money has been returned yet.
          </Alert>
        )}
      </div>

      {sellerOrder.canCancel && (
        <footer className="border-t border-line px-5 py-4">
          <Button variant="outline" size="sm" onClick={onCancel}>
            Cancel these items
          </Button>
          <p className="mt-2 text-xs text-muted">You can cancel until the seller starts preparing your order.</p>
        </footer>
      )}
    </section>
  );
}

function DetailSkeleton() {
  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_22rem]" role="status" aria-label="Loading your order">
      <div className="space-y-6">
        <Skeleton className="h-72 w-full rounded-lg" />
        <Skeleton className="h-72 w-full rounded-lg" />
      </div>
      <Skeleton className="h-64 w-full rounded-lg" />
    </div>
  );
}

function BackLink() {
  return (
    <Link
      href="/dashboard/orders"
      className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"
    >
      <ArrowLeft className="size-4" aria-hidden />
      My orders
    </Link>
  );
}

export function OrderDetail({ id }: { id: string }) {
  const { data: user } = useCurrentUser();
  const { data: order, isLoading, isError, error, refetch } = useOrder(id);
  const [cancelling, setCancelling] = useState<CustomerSellerOrder | null>(null);

  if (user?.role === "ADMIN") {
    return (
      <EmptyState
        icon={<PackageOpen />}
        title="Admin accounts do not place orders"
        description="Orders belong to customer and seller accounts."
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
            icon={<PackageOpen />}
            title="Order not found"
            description="This order does not exist, or it belongs to another account."
            action={
              <Link href="/dashboard/orders" className={buttonVariants()}>
                Go to my orders
              </Link>
            }
          />
        ) : (
          <ErrorState title="Unable to load this order" onRetry={() => refetch()} />
        )}
      </div>
    );
  }

  if (isLoading || !order) return <DetailSkeleton />;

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

      {order.sellerOrders.length > 1 && (
        <Alert variant="info">
          Each seller ships their own items, so this order has {order.sellerOrders.length} parts with their own status.
        </Alert>
      )}

      <div className="grid gap-8 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-6">
          {order.sellerOrders.map((sellerOrder) => (
            <SellerOrderCard
              key={sellerOrder.id}
              order={order}
              sellerOrder={sellerOrder}
              onCancel={() => setCancelling(sellerOrder)}
            />
          ))}
        </div>

        <aside className="h-fit space-y-6 lg:sticky lg:top-24">
          <section aria-label="Order totals" className="rounded-lg border border-line bg-surface p-6 shadow-soft">
            <h3 className="font-display text-lg text-ink">Summary</h3>
            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-muted">Subtotal</dt>
                <dd className="text-ink">{formatPrice(order.subtotal)}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-muted">Delivery</dt>
                <dd className="text-ink">{formatPrice(order.deliveryTotal)}</dd>
              </div>
              <div className="flex justify-between gap-4 border-t border-line pt-3 text-base font-medium text-ink">
                <dt>Total</dt>
                <dd>{formatPrice(order.total)}</dd>
              </div>
            </dl>

            {order.payment && (
              <div className="mt-5 border-t border-line pt-4 text-sm">
                <p className="font-medium text-ink">Payment</p>
                <p className="mt-1 text-muted">
                  {PAYMENT_METHOD_LABEL[order.payment.method]} · {describePayment(order.payment)}
                </p>
                <p className="mt-1 font-mono text-xs text-muted">{order.payment.reference}</p>
              </div>
            )}
          </section>

          <section aria-label="Delivery address" className="rounded-lg border border-line bg-surface p-6 shadow-soft">
            <h3 className="font-display text-lg text-ink">Delivery address</h3>
            <div className="mt-3 space-y-0.5 text-sm text-muted">
              <p className="text-ink">{address.fullName}</p>
              <p>{addressLines}</p>
              <p>{address.phone}</p>
            </div>
          </section>
        </aside>
      </div>

      {cancelling && (
        <CancelOrderDialog order={order} sellerOrder={cancelling} onClose={() => setCancelling(null)} />
      )}
    </div>
  );
}