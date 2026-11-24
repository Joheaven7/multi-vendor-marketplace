"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ClipboardList, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { PAYMENT_METHOD_LABEL, describePayment, formatDate } from "@/features/orders/format";
import type { OrderStatus } from "@/features/orders/types";
import { cn, formatPrice } from "@/lib/utils";
import { useAdminOrders } from "../hooks";

const TABS: { value: "" | OrderStatus; label: string }[] = [
  { value: "", label: "All" },
  { value: "PENDING", label: "Pending" },
  { value: "CONFIRMED", label: "Confirmed" },
  { value: "PROCESSING", label: "Processing" },
  { value: "SHIPPED", label: "Shipped" },
  { value: "DELIVERED", label: "Delivered" },
  { value: "CANCELLED", label: "Cancelled" },
  { value: "FAILED", label: "Failed payments" },
];

const isStatus = (value: string | null): value is OrderStatus =>
  TABS.some((tab) => tab.value !== "" && tab.value === value);

const OBJECT_ID = /^[a-f\d]{24}$/i;

export function AdminOrderList() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  // The filters live in the URL, so the overview can link straight to a filtered list.
  const statusParam = params.get("status");
  const status = isStatus(statusParam) ? statusParam : undefined;
  const search = params.get("search") ?? "";
  const sellerParam = params.get("sellerId");
  const sellerId = sellerParam && OBJECT_ID.test(sellerParam) ? sellerParam : undefined;
  const page = Math.max(1, Number(params.get("page")) || 1);

  const update = useCallback(
    (patch: { status?: string; search?: string; sellerId?: string; page?: number }) => {
      const next = new URLSearchParams(params.toString());
      for (const [key, value] of Object.entries(patch)) {
        if (value === undefined || value === "" || (key === "page" && value === 1)) next.delete(key);
        else next.set(key, String(value));
      }
      const query = next.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [params, pathname, router],
  );

  const [text, setText] = useState(search);
  useEffect(() => {
    const timer = setTimeout(() => {
      if (text.trim() !== search) update({ search: text.trim(), page: 1 });
    }, 400);
    return () => clearTimeout(timer);
  }, [text, search, update]);

  const { data, isLoading, isError, isFetching, refetch } = useAdminOrders({ status, search, sellerId, page });
  const filtering = Boolean(status || search || sellerId);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div role="tablist" aria-label="Filter orders by status" className="flex flex-wrap gap-2">
          {TABS.map((tab) => {
            const selected = (status ?? "") === tab.value;
            const count = data?.counts[tab.value === "" ? "ALL" : tab.value];
            return (
              <button
                key={tab.label}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => update({ status: tab.value, page: 1 })}
                className={cn(
                  "inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm transition-colors",
                  selected ? "border-ink bg-ink text-white" : "border-line-strong bg-surface text-ink hover:border-accent",
                )}
              >
                {tab.label}
                {count !== undefined && (
                  <span className={cn("text-xs tabular-nums", selected ? "text-white/80" : "text-muted")}>{count}</span>
                )}
              </button>
            );
          })}
        </div>

        <div className="relative w-full lg:w-72">
          <label htmlFor="admin-order-search" className="sr-only">
            Search by order number
          </label>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
          <input
            id="admin-order-search"
            type="search"
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="Search order number"
            className="h-11 w-full rounded-md border border-line-strong bg-surface pl-9 pr-9 text-base text-ink placeholder:text-subtle focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/30"
          />
          {text && (
            <button
              type="button"
              onClick={() => {
                setText("");
                update({ search: "", page: 1 });
              }}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted hover:text-ink"
            >
              <X className="size-4" />
            </button>
          )}
        </div>
      </div>

      {sellerId && (
        <p className="flex flex-wrap items-center gap-2 text-sm text-muted">
          Showing the orders of one seller.
          <button
            type="button"
            onClick={() => update({ sellerId: "", page: 1 })}
            className="font-medium text-accent hover:text-accent-hover"
          >
            Show all sellers
          </button>
        </p>
      )}

      {isError ? (
        <ErrorState title="Unable to load orders" onRetry={() => refetch()} />
      ) : isLoading || !data ? (
        <div className="space-y-3" role="status" aria-label="Loading orders">
          <Skeleton className="h-20 w-full rounded-lg" />
          <Skeleton className="h-20 w-full rounded-lg" />
          <Skeleton className="h-20 w-full rounded-lg" />
        </div>
      ) : data.items.length === 0 ? (
        <EmptyState
          icon={<ClipboardList />}
          title={filtering ? "No orders match" : "No orders yet"}
          description={filtering ? "Try another status or a different order number." : "Orders appear here as customers buy."}
          action={
            filtering ? (
              <Button
                variant="outline"
                onClick={() => {
                  setText("");
                  update({ status: "", search: "", sellerId: "", page: 1 });
                }}
              >
                Show all orders
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <ul
            aria-busy={isFetching}
            className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface shadow-soft"
          >
            {data.items.map((order) => (
              <li key={order.id}>
                <Link
                  href={`/admin/orders/${order.orderId}?part=${order.id}`}
                  className="grid gap-3 px-5 py-4 transition-colors hover:bg-canvas focus-visible:bg-canvas sm:grid-cols-[1fr_1.3fr_1fr_auto] sm:items-center"
                >
                  <div>
                    <p className="font-mono text-sm font-medium text-ink">{order.orderNumber}</p>
                    <p className="text-xs text-muted">{formatDate(order.placedAt)}</p>
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm text-ink">{order.seller.storeName}</p>
                    <p className="truncate text-xs text-muted">
                      {order.customerName} · {order.city}
                    </p>
                  </div>
                  <div>
                    <p className="text-sm font-medium text-ink">{formatPrice(order.total)}</p>
                    <p className="text-xs text-muted">
                      {order.payment
                        ? `${PAYMENT_METHOD_LABEL[order.payment.method]} · ${describePayment(order.payment)}`
                        : "No payment"}
                    </p>
                  </div>
                  <div className="sm:justify-self-end">
                    <StatusBadge status={order.status} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>

          {data.pagination.totalPages > 1 && (
            <nav aria-label="Pages of orders" className="flex items-center justify-between gap-4">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1 || isFetching}
                onClick={() => update({ page: page - 1 })}
              >
                Previous
              </Button>
              <p className="text-sm text-muted">
                Page {data.pagination.page} of {data.pagination.totalPages}
              </p>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= data.pagination.totalPages || isFetching}
                onClick={() => update({ page: page + 1 })}
              >
                Next
              </Button>
            </nav>
          )}
        </>
      )}
    </div>
  );
}