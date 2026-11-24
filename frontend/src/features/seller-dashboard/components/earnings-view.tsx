"use client";

import { useState } from "react";
import Link from "next/link";
import { Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate } from "@/features/orders/format";
import { isStoreInactive } from "@/features/seller-orders/hooks";
import { cn, formatPrice } from "@/lib/utils";
import { useSellerEarnings } from "../hooks";
import type { EarningStatus } from "../types";

const TABS: { value: "" | EarningStatus; label: string }[] = [
  { value: "", label: "All" },
  { value: "PENDING", label: "Pending" },
  { value: "EARNED", label: "Earned" },
  { value: "CANCELLED", label: "Cancelled" },
];

const PILL: Record<EarningStatus, string> = {
  EARNED: "bg-success-soft text-success",
  PENDING: "bg-warning-soft text-warning",
  CANCELLED: "bg-canvas text-muted",
};

const PILL_LABEL: Record<EarningStatus, string> = {
  EARNED: "Earned",
  PENDING: "Pending",
  CANCELLED: "Cancelled",
};

function Total({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-lg border border-line bg-surface p-5 shadow-soft">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-2 font-display text-3xl text-ink">{value}</p>
      <p className="mt-1 text-sm text-muted">{hint}</p>
    </div>
  );
}

export function EarningsView() {
  const [status, setStatus] = useState<"" | EarningStatus>("");
  const [page, setPage] = useState(1);
  const { data, isLoading, isError, error, isFetching, refetch } = useSellerEarnings({
    status: status || undefined,
    page,
  });

  if (isStoreInactive(error)) {
    return (
      <EmptyState
        icon={<Wallet />}
        title="Your store is not active"
        description="Your earnings are available once your store is approved and active."
      />
    );
  }
  if (isError) return <ErrorState title="Unable to load your earnings" onRetry={() => refetch()} />;
  if (isLoading || !data) {
    return (
      <div className="space-y-6" role="status" aria-label="Loading your earnings">
        <div className="grid gap-4 sm:grid-cols-3">
          {[0, 1, 2].map((key) => (
            <Skeleton key={key} className="h-28 w-full rounded-lg" />
          ))}
        </div>
        <Skeleton className="h-64 w-full rounded-lg" />
      </div>
    );
  }

  const { totals, items, pagination } = data;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <Total
          label="Earned"
          value={formatPrice(totals.earned.amount)}
          hint={`${totals.earned.count} delivered ${totals.earned.count === 1 ? "order" : "orders"}`}
        />
        <Total
          label="Pending"
          value={formatPrice(totals.pending.amount)}
          hint={`${totals.pending.count} open ${totals.pending.count === 1 ? "order" : "orders"}`}
        />
        <Total
          label="Cancelled"
          value={String(totals.cancelled.count)}
          hint={totals.cancelled.count === 1 ? "order, nothing earned" : "orders, nothing earned"}
        />
      </div>

      <p className="text-sm text-muted">
        You earn the items minus the marketplace commission, plus the delivery fee. It becomes &quot;earned&quot; when
        the order is delivered. Payouts are not part of this demo.
      </p>

      <div role="tablist" aria-label="Filter by status" className="flex flex-wrap gap-2">
        {TABS.map((tab) => {
          const selected = status === tab.value;
          return (
            <button
              key={tab.label}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => {
                setStatus(tab.value);
                setPage(1);
              }}
              className={cn(
                "rounded-full border px-3.5 py-1.5 text-sm transition-colors",
                selected ? "border-ink bg-ink text-white" : "border-line-strong bg-surface text-ink hover:border-accent",
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon={<Wallet />}
          title="No earnings yet"
          description="Each order you receive appears here with its commission and what you earn."
        />
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border border-line bg-surface shadow-soft" aria-busy={isFetching}>
            <table className="w-full min-w-[40rem] text-left text-sm">
              <caption className="sr-only">Earnings by order</caption>
              <thead className="border-b border-line text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th scope="col" className="px-5 py-3 font-medium">Order</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Items</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Commission</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Delivery</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">You earn</th>
                  <th scope="col" className="px-5 py-3 text-right font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {items.map((record) => (
                  <tr key={record.id}>
                    <th scope="row" className="px-5 py-3 text-left font-normal">
                      <Link
                        href={`/seller/orders?search=${encodeURIComponent(record.orderNumber)}`}
                        className="font-mono font-medium text-ink hover:text-accent"
                      >
                        {record.orderNumber}
                      </Link>
                      <span className="block text-xs text-muted">{formatDate(record.placedAt)}</span>
                    </th>
                    <td className="px-3 py-3 text-right text-ink">{formatPrice(record.itemsAmount)}</td>
                    <td className="px-3 py-3 text-right text-muted">
                      −{formatPrice(record.commissionAmount)}
                      <span className="block text-xs">{record.commissionRatePercent}%</span>
                    </td>
                    <td className="px-3 py-3 text-right text-muted">{formatPrice(record.deliveryFee)}</td>
                    <td className="px-3 py-3 text-right font-medium text-ink">{formatPrice(record.youEarn)}</td>
                    <td className="px-5 py-3 text-right">
                      <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-medium", PILL[record.status])}>
                        {PILL_LABEL[record.status]}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {pagination.totalPages > 1 && (
            <nav aria-label="Pages of earnings" className="flex items-center justify-between gap-4">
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
        </>
      )}
    </div>
  );
}