"use client";

import { useState } from "react";
import { BarChart3 } from "lucide-react";
import { BarChart } from "@/components/charts/bar-chart";
import { PeriodSelect, type Period } from "@/components/charts/period-select";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrentUser } from "@/features/auth/hooks";
import { isStoreInactive } from "@/features/seller-orders/hooks";
import { api } from "@/lib/api-client";
import { formatDayKey } from "@/lib/day-labels";
import { cn, formatPrice } from "@/lib/utils";
import { useQuery } from "@tanstack/react-query";
import type { SellerAnalytics } from "../types";

/** Matches the stock threshold used by the alerts and the Inventory page. */
const LOW_STOCK = 5;

function useSellerAnalytics(days: Period) {
  const { data: user } = useCurrentUser();
  return useQuery({
    queryKey: ["seller-analytics", days],
    queryFn: async () => (await api.get<{ analytics: SellerAnalytics }>(`/seller/analytics?days=${days}`)).analytics,
    enabled: user?.role === "SELLER",
    placeholderData: (previous) => previous,
    staleTime: 0,
    retry: (count, error) => !isStoreInactive(error) && count < 2,
  });
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-line bg-surface p-5 shadow-soft">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-2 font-display text-3xl text-ink">{value}</p>
    </div>
  );
}

export function SellerAnalyticsView() {
  const [days, setDays] = useState<Period>(30);
  const { data, isLoading, isError, error, isFetching, refetch } = useSellerAnalytics(days);

  if (isStoreInactive(error)) {
    return (
      <EmptyState
        icon={<BarChart3 />}
        title="Your store is not active"
        description="Analytics are available once your store is approved and active."
      />
    );
  }
  if (isError) return <ErrorState title="Unable to load analytics" onRetry={() => refetch()} />;
  if (isLoading || !data) return <Skeleton className="h-96 w-full rounded-lg" />;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">Sales that were not cancelled, counted on the day they were placed (Ethiopian time).</p>
        <PeriodSelect value={days} onChange={setDays} label="Analytics period" />
      </div>

      <div className={cn("grid gap-4 sm:grid-cols-3", isFetching && "opacity-70")} aria-busy={isFetching}>
        <Stat label="Sales" value={formatPrice(data.totals.amount)} />
        <Stat label="Orders" value={String(data.totals.orders)} />
        <Stat label="Items sold" value={String(data.totals.itemsSold)} />
      </div>

      <section aria-label="Sales per day" className="rounded-lg border border-line bg-surface p-5 shadow-soft">
        <h2 className="mb-4 text-sm font-medium text-ink">Sales per day</h2>
        <BarChart
          ariaLabel={`Sales per day over the last ${data.period.days} days`}
          formatValue={formatPrice}
          data={data.salesByDay.map((day) => ({
            label: formatDayKey(day.date),
            value: day.amount,
            tooltip: `${formatDayKey(day.date)}: ${formatPrice(day.amount)} from ${day.orders} ${day.orders === 1 ? "order" : "orders"}`,
          }))}
        />
      </section>

      <section aria-labelledby="products-heading">
        <h2 id="products-heading" className="mb-3 font-display text-xl text-ink">
          Products
        </h2>
        {data.products.length === 0 ? (
          <p className="rounded-lg border border-dashed border-line-strong px-4 py-10 text-center text-sm text-muted">
            No sales of your products in this period.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-line bg-surface shadow-soft">
            <table className="w-full min-w-[36rem] text-left text-sm">
              <caption className="sr-only">Sales by product</caption>
              <thead className="border-b border-line text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th scope="col" className="px-5 py-3 font-medium">Product</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Units</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Orders</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Revenue</th>
                  <th scope="col" className="px-5 py-3 text-right font-medium">Stock left</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.products.map((product) => (
                  <tr key={product.productId}>
                    <th scope="row" className="px-5 py-3 text-left font-medium text-ink">{product.name}</th>
                    <td className="px-3 py-3 text-right tabular-nums text-ink">{product.unitsSold}</td>
                    <td className="px-3 py-3 text-right tabular-nums text-muted">{product.orders}</td>
                    <td className="px-3 py-3 text-right tabular-nums text-ink">{formatPrice(product.revenue)}</td>
                    <td
                      className={cn(
                        "px-5 py-3 text-right tabular-nums",
                        product.stockOnHand <= LOW_STOCK ? "font-medium text-warning" : "text-muted",
                      )}
                    >
                      {product.stockOnHand}
                      {product.stockOnHand <= LOW_STOCK && <span className="sr-only"> (low stock)</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}