import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { SellerOverview } from "@/features/seller-dashboard/components/seller-overview";

export const metadata: Metadata = { title: "Overview" };

export default function SellerOverviewPage() {
  return (
    <>
      <PageHeader title="Overview" description="How your store is doing, and what needs you today." />
      <SellerOverview />
    </>
  );
}