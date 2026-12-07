"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ClipboardList, ImageIcon } from "lucide-react";
import { BarChart } from "@/components/charts/bar-chart";
import { PeriodSelect, type Period } from "@/components/charts/period-select";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { isStoreInactive } from "@/features/seller-orders/hooks";
import { formatDayKey } from "@/lib/day-labels";
import { cn, formatPrice } from "@/lib/utils";
import { useSellerDashboard } from "../hooks";

type AttentionCardProps = { title: string; value: number; hint: string; href: string; cta: string };

/** Something that may need the seller today. It is highlighted when there is something to do. */
function AttentionCard({ title, value, hint, href, cta }: AttentionCardProps) {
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

function OverviewSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading your overview">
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

export function SellerOverview() {
  const [days, setDays] = useState<Period>(30);
  const { data, isLoading, isError, error, isFetching, refetch } = useSellerDashboard(days);

  if (isStoreInactive(error)) {
    return (
      <EmptyState
        icon={<ClipboardList />}
        title="Your store is not active"
        description="Your numbers are available once your store is approved and active. Contact support for help."
      />
    );
  }
  if (isError) return <ErrorState title="Unable to load your overview" onRetry={() => refetch()} />;
  if (isLoading || !data) return <OverviewSkeleton />;

  const { orders, sales, earnings, catalog } = data;

  const openHint =
    Object.entries(orders.open)
      .filter(([, count]) => count > 0)
      .map(([status, count]) => `${count} ${status.toLowerCase()}`)
      .join(" · ") || "Nothing waiting for you";

  const stockProblems = catalog.lowStock + catalog.outOfStock;
  const stockHint =
    stockProblems === 0
      ? "All your products are well stocked"
      : `${catalog.outOfStock} out of stock · ${catalog.lowStock} running low`;

  const reviewCount = catalog.products.PENDING_REVIEW;

  return (
    <div className="space-y-8">
      <section aria-label="Needs your attention">
        <h2 className="mb-3 font-display text-xl text-ink">Needs your attention</h2>
        <div className="grid gap-4 md:grid-cols-3">
          <AttentionCard
            title="Orders to handle"
            value={orders.toHandle}
            hint={openHint}
            href="/seller/orders"
            cta="Open orders"
          />
          <AttentionCard
            title="Low or out of stock"
            value={stockProblems}
            hint={stockHint}
            href="/seller/inventory"
            cta="Update inventory"
          />
          <AttentionCard
            title="Products in review"
            value={reviewCount}
            hint={`${catalog.products.PUBLISHED} published · ${catalog.products.DRAFT} drafts · ${catalog.products.REJECTED} rejected`}
            href="/seller/products"
            cta="Manage products"
          />
        </div>
      </section>

      <section aria-label="Performance" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-xl text-ink">How your store is doing</h2>
          <PeriodSelect value={days} onChange={setDays} label="Period for sales and earnings" />
        </div>

        <div className={cn("grid gap-4 sm:grid-cols-2 lg:grid-cols-4", isFetching && "opacity-70")} aria-busy={isFetching}>
          <Metric
            label="Sales"
            value={formatPrice(sales.amount)}
            hint={`${sales.orders} ${sales.orders === 1 ? "order" : "orders"} · ${sales.itemsSold} ${sales.itemsSold === 1 ? "item" : "items"}`}
          />
          <Metric label="Earned" value={formatPrice(earnings.earnedInPeriod)} hint="From orders delivered in this period" />
          <Metric label="Pending" value={formatPrice(earnings.pending)} hint="From orders still open" />
          <div className="rounded-lg border border-line bg-surface p-5 shadow-soft">
            <p className="text-sm text-muted">Total earned</p>
            <p className="mt-2 font-display text-3xl text-ink">{formatPrice(earnings.earnedTotal)}</p>
            <Link href="/seller/earnings" className="mt-1 inline-block text-sm font-medium text-accent hover:text-accent-hover">
              See every record
            </Link>
          </div>
        </div>

        <div className="rounded-lg border border-line bg-surface p-5 shadow-soft">
          <h3 className="mb-4 text-sm font-medium text-ink">Sales per day</h3>
          <BarChart
            ariaLabel={`Sales per day over the last ${data.period.days} days`}
            formatValue={formatPrice}
            data={data.salesByDay.map((day) => ({
              label: formatDayKey(day.date),
              value: day.amount,
              tooltip: `${formatDayKey(day.date)}: ${formatPrice(day.amount)} from ${day.orders} ${day.orders === 1 ? "order" : "orders"}`,
            }))}
          />
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section aria-label="Top products" className="rounded-lg border border-line bg-surface p-5 shadow-soft">
          <h2 className="font-display text-lg text-ink">Best sellers</h2>
          {data.topProducts.length === 0 ? (
            <p className="mt-3 text-sm text-muted">No sales in this period yet.</p>
          ) : (
            <ol className="mt-3 divide-y divide-line">
              {data.topProducts.map((product, index) => (
                <li key={product.productId} className="flex items-center gap-3 py-3">
                  <span className="w-5 text-sm text-muted" aria-hidden>
                    {index + 1}
                  </span>
                  <span className="relative block size-12 shrink-0 overflow-hidden rounded-md border border-line bg-canvas">
                    {product.image ? (
                      <Image src={product.image} alt="" fill sizes="48px" className="object-cover" />
                    ) : (
                      <span className="flex size-full items-center justify-center text-subtle" aria-hidden>
                        <ImageIcon className="size-4" />
                      </span>
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-ink">{product.name}</p>
                    <p className="text-xs text-muted">
                      {product.unitsSold} sold · {formatPrice(product.amount)}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>

        <section aria-label="Items to restock" className="rounded-lg border border-line bg-surface p-5 shadow-soft">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-lg text-ink">Running low</h2>
            <Link href="/seller/inventory" className="text-sm font-medium text-accent hover:text-accent-hover">
              Update stock
            </Link>
          </div>
          {catalog.lowStockItems.length === 0 ? (
            <p className="mt-3 text-sm text-muted">Nothing is running low.</p>
          ) : (
            <ul className="mt-3 divide-y divide-line">
              {catalog.lowStockItems.map((item) => (
                <li key={item.variantId} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-ink">{item.productName}</p>
                    <p className="truncate text-xs text-muted">
                      {item.optionSummary && `${item.optionSummary} · `}
                      <span className="font-mono">{item.sku}</span>
                    </p>
                  </div>
                  <span
                    className={cn(
                      "shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium",
                      item.stock === 0 ? "bg-danger-soft text-danger" : "bg-warning-soft text-warning",
                    )}
                  >
                    {item.stock === 0 ? "Out of stock" : `${item.stock} left`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <details className="rounded-lg border border-line bg-surface p-5 text-sm text-muted">
        <summary className="cursor-pointer font-medium text-ink">How these numbers are calculated</summary>
        <ul className="mt-3 list-disc space-y-1 pl-5">
          <li>
            <strong className="text-ink">Sales</strong>: the items of orders that are not cancelled, counted on the day
            they were placed (Ethiopian time).
          </li>
          <li>
            <strong className="text-ink">Earned</strong>: for delivered orders, the items minus the marketplace
            commission, plus the delivery fee you keep.
          </li>
          <li>
            <strong className="text-ink">Pending</strong>: the same, for orders that are still open.
          </li>
          <li>
            <strong className="text-ink">Running low</strong>: variants of published products at or below each
            product&apos;s own low-stock threshold (default {catalog.lowStockThreshold}).
          </li>
        </ul>
      </details>
    </div>
  );
}