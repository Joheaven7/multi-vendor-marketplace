import { Suspense } from "react";
import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { AdminOrderList } from "@/features/admin-orders/components/admin-order-list";

export const metadata: Metadata = { title: "Orders" };

export default function AdminOrdersPage() {
  return (
    <>
      <PageHeader title="Orders" description="Every seller order, including failed payments. Open one to step in." />
      {/* The list reads the filters from the URL, which needs a Suspense boundary. */}
      <Suspense fallback={<Skeleton className="h-64 w-full rounded-lg" />}>
        <AdminOrderList />
      </Suspense>
    </>
  );
}