import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { SellerAnalyticsView } from "@/features/seller-analytics/components/analytics-view";

export const metadata: Metadata = { title: "Analytics" };

export default function SellerAnalyticsPage() {
  return (
    <>
      <PageHeader title="Analytics" description="Sales and product performance over time." />
      <SellerAnalyticsView />
    </>
  );
}