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
import { formatDate } from "@/features/orders/format";
import { cn, formatPrice } from "@/lib/utils";
import { isStoreInactive, useSellerOrders } from "../hooks";
import { TABS, WAITING_HINT, isSellerStatusFilter } from "../labels";

type UrlPatch = { status?: string; search?: string; page?: number };

export function SellerOrderList() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  // The filters live in the URL, so refresh and the Back button keep the seller's place.
  const statusParam = params.get("status");
  const status = isSellerStatusFilter(statusParam) ? statusParam : undefined;
  const search = params.get("search") ?? "";
  const page = Math.max(1, Number(params.get("page")) || 1);

  const update = useCallback(
    (patch: UrlPatch) => {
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

  // Typing in the search box updates the URL shortly after the seller stops typing.
  const [text, setText] = useState(search);
  useEffect(() => {
    const timer = setTimeout(() => {
      if (text.trim() !== search) update({ search: text.trim(), page: 1 });
    }, 400);
    return () => clearTimeout(timer);
  }, [text, search, update]);

  const { data, isLoading, isError, error, isFetching, refetch } = useSellerOrders({ status, search, page });

  if (isStoreInactive(error)) {
    return (
      <EmptyState
        icon={<ClipboardList />}
        title="Your store is not active"
        description="You cannot process orders while your store is suspended or waiting for approval. Contact support for help."
      />
    );
  }

  const counts = data?.counts;
  const filtering = Boolean(status || search);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div role="tablist" aria-label="Filter orders by status" className="flex flex-wrap gap-2">
          {TABS.map((tab) => {
            const selected = (status ?? "") === tab.value;
            return (
              <button
                key={tab.label}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => update({ status: tab.value, page: 1 })}
                className={cn(
                  "inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm transition-colors",
                  selected
                    ? "border-ink bg-ink text-white"
                    : "border-line-strong bg-surface text-ink hover:border-accent",
                )}
              >
                {tab.label}
                {counts && (
                  <span className={cn("text-xs tabular-nums", selected ? "text-white/80" : "text-muted")}>
                    {counts[tab.count]}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="relative w-full lg:w-72">
          <label htmlFor="order-search" className="sr-only">
            Search by order number
          </label>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
          <input
            id="order-search"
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

      {isError ? (
        <ErrorState title="Unable to load your orders" onRetry={() => refetch()} />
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
          description={
            filtering
              ? "Try another status or a different order number."
              : "When a customer buys one of your products, the order appears here."
          }
          action={
            filtering ? (
              <Button
                variant="outline"
                onClick={() => {
                  setText("");
                  update({ status: "", search: "", page: 1 });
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
                  href={`/seller/orders/${order.id}`}
                  className="grid gap-3 px-5 py-4 transition-colors hover:bg-canvas focus-visible:bg-canvas sm:grid-cols-[1fr_1.4fr_auto_11rem] sm:items-center"
                >
                  <div>
                    <p className="font-mono text-sm font-medium text-ink">{order.orderNumber}</p>
                    <p className="text-xs text-muted">{formatDate(order.placedAt)}</p>
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm text-ink">{order.recipientName}</p>
                    <p className="truncate text-xs text-muted">
                      {order.city} · {order.itemCount} {order.itemCount === 1 ? "item" : "items"}
                    </p>
                  </div>
                  <div className="sm:text-right">
                    <p className="text-sm font-medium text-ink">{formatPrice(order.total)}</p>
                    <p className="text-xs text-muted">You earn {formatPrice(order.youEarn)}</p>
                  </div>
                  <div className="flex flex-col items-start gap-1 sm:items-end">
                    <StatusBadge status={order.status} />
                    {order.nextActions.length > 0 && WAITING_HINT[order.status] && (
                      <span className="text-xs text-warning">{WAITING_HINT[order.status]}</span>
                    )}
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