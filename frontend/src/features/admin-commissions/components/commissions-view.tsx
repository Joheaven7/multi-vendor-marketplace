"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrentUser } from "@/features/auth/hooks";
import { formatDate } from "@/features/orders/format";
import { api } from "@/lib/api-client";
import { cn, formatPrice } from "@/lib/utils";

type Status = "PENDING" | "EARNED" | "CANCELLED";

type CommissionItem = {
  id: string;
  sellerOrderId: string;
  sellerOrderNumber: string;
  orderId: string;
  orderStatus: string;
  seller: { id: string; storeName: string };
  orderAmount: number;
  ratePercent: number;
  commissionAmount: number;
  status: Status;
  earnedAt: string | null;
};

type CommissionList = {
  totals: Record<Status, { amount: number; count: number }>;
  items: CommissionItem[];
  pagination: { page: number; totalPages: number };
};

const TABS: { value: "" | Status; label: string }[] = [
  { value: "", label: "All" },
  { value: "PENDING", label: "Pending" },
  { value: "EARNED", label: "Earned" },
  { value: "CANCELLED", label: "Cancelled" },
];

const PILL: Record<Status, string> = {
  EARNED: "bg-success-soft text-success",
  PENDING: "bg-warning-soft text-warning",
  CANCELLED: "bg-canvas text-muted",
};

function Total({ label, amount, count }: { label: string; amount: number; count: number }) {
  return (
    <div className="rounded-lg border border-line bg-surface p-5 shadow-soft">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-2 font-display text-3xl text-ink">{formatPrice(amount)}</p>
      <p className="mt-1 text-sm text-muted">{count} {count === 1 ? "order" : "orders"}</p>
    </div>
  );
}

export function CommissionsView() {
  const { data: user } = useCurrentUser();
  const [status, setStatus] = useState<"" | Status>("");
  const [page, setPage] = useState(1);

  const { data, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: ["admin-commissions", status, page],
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(page), limit: "15" });
      if (status) params.set("status", status);
      return api.get<CommissionList>(`/admin/commissions?${params.toString()}`);
    },
    enabled: user?.role === "ADMIN",
    placeholderData: (previous) => previous,
  });

  if (isError) return <ErrorState title="Unable to load commissions" onRetry={() => refetch()} />;
  if (isLoading || !data) return <Skeleton className="h-96 w-full rounded-lg" />;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <Total label="Earned" amount={data.totals.EARNED.amount} count={data.totals.EARNED.count} />
        <Total label="Pending" amount={data.totals.PENDING.amount} count={data.totals.PENDING.count} />
        <Total label="Cancelled" amount={data.totals.CANCELLED.amount} count={data.totals.CANCELLED.count} />
      </div>
      <p className="text-sm text-muted">
        Commission is taken from the items of each seller order. It becomes earned when the order is delivered, and is
        cancelled if the order is cancelled or fails. Totals here cover every record, whatever filter is applied.
      </p>

      <div role="tablist" aria-label="Filter commissions by status" className="flex flex-wrap gap-2">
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

      {data.items.length === 0 ? (
        <EmptyState icon={<Wallet />} title="No commission records" description="Records appear as orders are placed." />
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border border-line bg-surface shadow-soft" aria-busy={isFetching}>
            <table className="w-full min-w-[44rem] text-left text-sm">
              <caption className="sr-only">Commission records</caption>
              <thead className="border-b border-line text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th scope="col" className="px-5 py-3 font-medium">Seller order</th>
                  <th scope="col" className="px-3 py-3 font-medium">Seller</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Items</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Rate</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Commission</th>
                  <th scope="col" className="px-5 py-3 text-right font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.items.map((record) => (
                  <tr key={record.id}>
                    <th scope="row" className="px-5 py-3 text-left font-normal">
                      <Link
                        href={`/admin/orders/${record.orderId}?part=${record.sellerOrderId}`}
                        className="font-mono font-medium text-ink hover:text-accent"
                      >
                        {record.sellerOrderNumber}
                      </Link>
                      <span className="block text-xs text-muted">Order {record.orderStatus.toLowerCase()}</span>
                    </th>
                    <td className="px-3 py-3 text-ink">{record.seller.storeName}</td>
                    <td className="px-3 py-3 text-right text-muted">{formatPrice(record.orderAmount)}</td>
                    <td className="px-3 py-3 text-right text-muted">{record.ratePercent}%</td>
                    <td className="px-3 py-3 text-right font-medium text-ink">{formatPrice(record.commissionAmount)}</td>
                    <td className="px-5 py-3 text-right">
                      <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-medium", PILL[record.status])}>
                        {record.status.charAt(0) + record.status.slice(1).toLowerCase()}
                      </span>
                      {record.earnedAt && (
                        <span className="block text-xs text-muted">{formatDate(record.earnedAt)}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {data.pagination.totalPages > 1 && (
            <nav aria-label="Pages of commissions" className="flex items-center justify-between gap-4">
              <Button variant="outline" size="sm" disabled={page <= 1 || isFetching} onClick={() => setPage(page - 1)}>
                Previous
              </Button>
              <p className="text-sm text-muted">
                Page {data.pagination.page} of {data.pagination.totalPages}
              </p>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= data.pagination.totalPages || isFetching}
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