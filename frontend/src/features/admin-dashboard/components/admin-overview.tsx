"use client";

import { useState } from "react";
import Link from "next/link";
import { BarChart } from "@/components/charts/bar-chart";
import { PeriodSelect, type Period } from "@/components/charts/period-select";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import type { OrderStatus } from "@/features/orders/types";
import { formatDayKey } from "@/lib/day-labels";
import { cn, formatPrice } from "@/lib/utils";
import { useAdminDashboard } from "../hooks";

function AttentionCard({ title, value, hint, href, cta }: { title: string; value: number; hint: string; href: string; cta: string }) {
  return (
    <Link
      href={href}
      className={cn(
        "block rounded-lg border bg-surface p-5 shadow-soft transition-colors hover:border-accent",
        value > 0 ? "border-warning/40" : "border-line",
      )}
    >
      <p className="text-sm text-muted">{title}</p>
      <p className="mt-2 font-display text-4xl text-ink">{value}</p>
      <p className="mt-1 min-h-5 text-sm text-muted">{hint}</p>
      <p className="mt-3 text-sm font-medium text-accent">{cta}</p>
    </Link>
  );
}

function Metric({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-lg border border-line bg-surface p-5 shadow-soft">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-2 font-display text-3xl text-ink">{value}</p>
      <p className="mt-1 text-sm text-muted">{hint}</p>
    </div>
  );
}

const STATUS_ORDER: { status: OrderStatus; label: string }[] = [
  { status: "PENDING", label: "Pending" },
  { status: "CONFIRMED", label: "Confirmed" },
  { status: "PROCESSING", label: "Processing" },
  { status: "SHIPPED", label: "Shipped" },
  { status: "DELIVERED", label: "Delivered" },
  { status: "CANCELLED", label: "Cancelled" },
  { status: "FAILED", label: "Failed payments" },
];

export function AdminOverview() {
  const [days, setDays] = useState<Period>(30);
  const { data, isLoading, isError, isFetching, refetch } = useAdminDashboard(days);

  if (isError) return <ErrorState title="Unable to load the overview" onRetry={() => refetch()} />;
  if (isLoading || !data) {
    return (
      <div className="space-y-6" role="status" aria-label="Loading the overview">
        <div className="grid gap-4 md:grid-cols-3">
          {[0, 1, 2].map((key) => (
            <Skeleton key={key} className="h-36 w-full rounded-lg" />
          ))}
        </div>
        <Skeleton className="h-10 w-72 rounded-md" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((key) => (
            <Skeleton key={key} className="h-28 w-full rounded-lg" />
          ))}
        </div>
        <Skeleton className="h-64 w-full rounded-lg" />
      </div>
    );
  }

  const { revenue, sales, orders, people, queues } = data;

  return (
    <div className="space-y-8">
      <section aria-label="Needs an admin" className="space-y-3">
        <h2 className="font-display text-xl text-ink">Needs your attention</h2>
        <div className="grid gap-4 md:grid-cols-3">
          <AttentionCard
            title="Sellers awaiting approval"
            value={queues.sellersAwaitingApproval}
            hint="Applications to review"
            href="/admin/sellers"
            cta="Review sellers"
          />
          <AttentionCard
            title="Products awaiting review"
            value={queues.productsAwaitingReview}
            hint="Waiting to be published"
            href="/admin/products"
            cta="Review products"
          />
          <AttentionCard
            title="Failed payments"
            value={queues.failedPayments}
            hint={`In the last ${data.period.days} days`}
            href="/admin/orders?status=FAILED"
            cta="See failed payments"
          />
        </div>
      </section>

      <section aria-label="Performance" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-xl text-ink">How the marketplace is doing</h2>
          <PeriodSelect value={days} onChange={setDays} label="Period for sales and revenue" />
        </div>

        <div className={cn("grid gap-4 sm:grid-cols-2 lg:grid-cols-4", isFetching && "opacity-70")} aria-busy={isFetching}>
          <Metric
            label="Platform revenue"
            value={formatPrice(revenue.earnedInPeriod)}
            hint="Commission from orders delivered in this period"
          />
          <Metric label="Expected revenue" value={formatPrice(revenue.expected)} hint="Commission from open orders" />
          <Metric label="Total revenue" value={formatPrice(revenue.earnedTotal)} hint="Commission earned, all time" />
          <Metric
            label="Sales"
            value={formatPrice(sales.amount)}
            hint={`${sales.orders} ${sales.orders === 1 ? "order" : "orders"} placed`}
          />
        </div>

        <div className="rounded-lg border border-line bg-surface p-5 shadow-soft">
          <h3 className="mb-4 text-sm font-medium text-ink">Sales per day</h3>
          <BarChart
            ariaLabel={`Sales per day over the last ${data.period.days} days`}
            formatValue={formatPrice}
            data={data.ordersByDay.map((day) => ({
              label: formatDayKey(day.date),
              value: day.amount,
              tooltip: `${formatDayKey(day.date)}: ${formatPrice(day.amount)} from ${day.orders} ${day.orders === 1 ? "order" : "orders"}`,
            }))}
          />
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section aria-label="Top sellers" className="rounded-lg border border-line bg-surface p-5 shadow-soft">
          <h2 className="font-display text-lg text-ink">Top sellers</h2>
          {data.topSellers.length === 0 ? (
            <p className="mt-3 text-sm text-muted">No sales in this period yet.</p>
          ) : (
            <ol className="mt-3 divide-y divide-line">
              {data.topSellers.map((seller, index) => (
                <li key={seller.sellerId} className="flex items-center gap-3 py-3">
                  <span className="w-5 text-sm text-muted" aria-hidden>
                    {index + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/admin/orders?sellerId=${seller.sellerId}`}
                      className="block truncate text-sm font-medium text-ink hover:text-accent"
                    >
                      {seller.storeName}
                    </Link>
                    <p className="text-xs text-muted">
                      {seller.orders} {seller.orders === 1 ? "order" : "orders"} · commission{" "}
                      {formatPrice(seller.commission)}
                    </p>
                  </div>
                  <p className="text-sm font-medium text-ink">{formatPrice(seller.amount)}</p>
                </li>
              ))}
            </ol>
          )}
        </section>

        <section aria-label="Orders by status" className="rounded-lg border border-line bg-surface p-5 shadow-soft">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="font-display text-lg text-ink">Orders</h2>
            <p className="text-sm text-muted">{orders.open} open</p>
          </div>
          <ul className="mt-3 divide-y divide-line">
            {STATUS_ORDER.map(({ status, label }) => (
              <li key={status}>
                <Link
                  href={`/admin/orders?status=${status}`}
                  className="flex items-center justify-between py-2.5 text-sm hover:text-accent"
                >
                  <span className="text-ink">{label}</span>
                  <span className="tabular-nums text-muted">{orders.byStatus[status]}</span>
                </Link>
              </li>
            ))}
          </ul>
          <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-line pt-4 text-sm">
            <div>
              <dt className="text-muted">Customers</dt>
              <dd className="text-ink">
                {people.totalCustomers} <span className="text-muted">(+{people.newCustomers} new)</span>
              </dd>
            </div>
            <div>
              <dt className="text-muted">Active sellers</dt>
              <dd className="text-ink">
                {people.activeSellers} <span className="text-muted">(+{people.newSellers} applied)</span>
              </dd>
            </div>
          </dl>
        </section>
      </div>

      <details className="rounded-lg border border-line bg-surface p-5 text-sm text-muted">
        <summary className="cursor-pointer font-medium text-ink">How these numbers are calculated</summary>
        <ul className="mt-3 list-disc space-y-1 pl-5">
          <li>
            <strong className="text-ink">Sales</strong>: the items of orders that are not cancelled and whose payment
            did not fail, counted on the day they were placed (Ethiopian time).
          </li>
          <li>
            <strong className="text-ink">Platform revenue</strong>: the commission of delivered orders. Expected revenue
            is the commission of orders that are still open.
          </li>
          <li>
            <strong className="text-ink">Failed payments</strong> are never counted as orders. They are listed here so
            you can look into them.
          </li>
        </ul>
      </details>
    </div>
  );
}