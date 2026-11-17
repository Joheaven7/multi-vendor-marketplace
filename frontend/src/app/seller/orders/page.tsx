import { Suspense } from "react";
import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { SellerOrderList } from "@/features/seller-orders/components/seller-order-list";

export const metadata: Metadata = { title: "Orders" };

export default function SellerOrdersPage() {
  return (
    <>
      <PageHeader title="Orders" description="Orders from your customers. Only your own items are shown." />
      {/* The list reads the filters from the URL, which needs a Suspense boundary. */}
      <Suspense fallback={<Skeleton className="h-64 w-full rounded-lg" />}>
        <SellerOrderList />
      </Suspense>
    </>
  );
}