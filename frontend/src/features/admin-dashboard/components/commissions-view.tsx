"use client";

import { useState } from "react";
import Link from "next/link";
import { PeriodSelect, type Period } from "@/components/charts/period-select";
import { buttonVariants } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useAdminSettings } from "@/features/admin-settings/hooks";
import { formatPrice } from "@/lib/utils";
import { useAdminDashboard } from "../hooks";

function CommissionMetric({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-lg border border-line bg-surface p-5 shadow-soft">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-2 font-display text-3xl text-ink">{value}</p>
      <p className="mt-1 text-sm text-muted">{hint}</p>
    </div>
  );
}

export function CommissionsView() {
  const [days, setDays] = useState<Period>(30);
  const { data, isLoading, isError, isFetching, refetch } = useAdminDashboard(days);
  const settings = useAdminSettings();

  if (isError) return <ErrorState title="Unable to load commission numbers" onRetry={() => refetch()} />;
  if (isLoading || !data) {
    return (
      <div className="space-y-6" role="status" aria-label="Loading commissions">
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

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <PeriodSelect value={days} onChange={setDays} />
          {isFetching && <span className="text-xs text-muted">Updating…</span>}
        </div>
        <Link href="/admin/settings" className={buttonVariants({ variant: "outline", size: "sm" })}>
          Change commission rate
        </Link>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <CommissionMetric
          label="Commission earned"
          value={formatPrice(data.revenue.earnedInPeriod)}
          hint={`Delivered in the last ${days} days`}
        />
        <CommissionMetric
          label="Total earned"
          value={formatPrice(data.revenue.earnedTotal)}
          hint="All delivered orders to date"
        />
        <CommissionMetric
          label="Expected commission"
          value={formatPrice(data.revenue.expected)}
          hint="On open orders before delivery"
        />
        <CommissionMetric
          label="Current rate"
          value={settings.data ? `${settings.data.commissionRatePercent}%` : "—"}
          hint={
            settings.data
              ? `Delivery fee: ${formatPrice(settings.data.deliveryFee)} per seller`
              : "Items subtotal percentage"
          }
        />
      </div>

      <section className="rounded-lg border border-line bg-surface p-6 shadow-soft" aria-label="Commission by top sellers">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-xl text-ink">Commission by top sellers</h2>
            <p className="mt-1 text-sm text-muted">Calculated on item subtotals over the last {days} days.</p>
          </div>
          <Link href="/admin/orders" className="text-sm font-medium text-accent hover:text-accent-hover">
            View all orders
          </Link>
        </div>

        {data.topSellers.length === 0 ? (
          <p className="mt-6 text-sm text-muted">No completed seller orders in this period yet.</p>
        ) : (
          <div className="mt-5 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs uppercase tracking-wider text-muted">
                  <th className="pb-3 pr-4 font-medium">Seller</th>
                  <th className="pb-3 pr-4 font-medium">Orders</th>
                  <th className="pb-3 pr-4 font-medium">Sales</th>
                  <th className="pb-3 font-medium">Commission</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.topSellers.map((seller) => (
                  <tr key={seller.sellerId}>
                    <td className="py-3 pr-4 font-medium text-ink">
                      <Link href={`/admin/orders?sellerId=${seller.sellerId}`} className="hover:text-accent">
                        {seller.storeName}
                      </Link>
                    </td>
                    <td className="py-3 pr-4 text-muted">{seller.orders}</td>
                    <td className="py-3 pr-4 text-ink">{formatPrice(seller.amount)}</td>
                    <td className="py-3 font-medium text-ink">{formatPrice(seller.commission)}</td>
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
