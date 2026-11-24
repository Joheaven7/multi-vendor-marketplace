import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { EarningsView } from "@/features/seller-dashboard/components/earnings-view";

export const metadata: Metadata = { title: "Earnings" };

export default function SellerEarningsPage() {
  return (
    <>
      <PageHeader title="Earnings" description="What you earn from each order, and how it is calculated." />
      <EarningsView />
    </>
  );
}