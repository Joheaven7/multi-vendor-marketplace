"use client";

import { useState } from "react";
import Link from "next/link";
import { PackageOpen } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { useCurrentUser } from "@/features/auth/hooks";
import { formatPrice } from "@/lib/utils";
import { formatDate } from "../format";
import { useOrders } from "../hooks";

export function OrderList() {
  const { data: user } = useCurrentUser();
  const [page, setPage] = useState(1);
  const { data, isLoading, isError, isFetching, refetch } = useOrders(page);

  if (user?.role === "ADMIN") {
    return (
      <EmptyState
        icon={<PackageOpen />}
        title="Admin accounts do not place orders"
        description="Orders belong to customer and seller accounts."
      />
    );
  }

  if (isError) return <ErrorState title="Unable to load your orders" onRetry={() => refetch()} />;

  if (isLoading || !data) {
    return (
      <div className="space-y-4" role="status" aria-label="Loading your orders">
        <Skeleton className="h-40 w-full rounded-lg" />
        <Skeleton className="h-40 w-full rounded-lg" />
      </div>
    );
  }

  if (data.items.length === 0) {
    return (
      <EmptyState
        icon={<PackageOpen />}
        title="No orders yet"
        description="When you place an order, you can follow it here."
        action={
          <Link href="/shop" className={buttonVariants()}>
            Start shopping
          </Link>
        }
      />
    );
  }

  const { pagination } = data;

  return (
    <div className="space-y-6">
      <ul className="space-y-4" aria-busy={isFetching}>
        {data.items.map((order) => (
          <li key={order.id} className="rounded-lg border border-line bg-surface shadow-soft">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
              <div>
                <Link
                  href={`/dashboard/orders/${order.id}`}
                  className="font-display text-xl text-ink hover:text-accent"
                >
                  Order #{order.orderNumber}
                </Link>
                <p className="mt-0.5 text-sm text-muted">
                  Placed {formatDate(order.placedAt)} · {order.itemCount} {order.itemCount === 1 ? "item" : "items"}
                </p>
              </div>
              <div className="flex items-center gap-4">
                <StatusBadge status={order.status} />
                <span className="font-medium text-ink">{formatPrice(order.total)}</span>
              </div>
            </div>

            <ul className="divide-y divide-line px-5">
              {order.sellerOrders.map((sellerOrder) => (
                <li key={sellerOrder.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                  <div className="min-w-0">
                    <p className="truncate text-ink">{sellerOrder.storeName}</p>
                    <p className="font-mono text-xs text-muted">{sellerOrder.orderNumber}</p>
                  </div>
                  <StatusBadge status={sellerOrder.status} />
                </li>
              ))}
            </ul>

            <div className="border-t border-line px-5 py-3">
              <Link
                href={`/dashboard/orders/${order.id}`}
                className="text-sm font-medium text-accent hover:text-accent-hover"
              >
                View details and tracking
              </Link>
            </div>
          </li>
        ))}
      </ul>

      {pagination.totalPages > 1 && (
        <nav aria-label="Pages of orders" className="flex items-center justify-between gap-4">
          <Button variant="outline" size="sm" disabled={page <= 1 || isFetching} onClick={() => setPage(page - 1)}>
            Previous
          </Button>
          <p className="text-sm text-muted">
            Page {pagination.page} of {pagination.totalPages}
          </p>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= pagination.totalPages || isFetching}
            onClick={() => setPage(page + 1)}
          >
            Next
          </Button>
        </nav>
      )}
    </div>
  );
}