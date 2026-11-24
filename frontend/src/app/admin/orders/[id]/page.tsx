import { Suspense } from "react";
import type { Metadata } from "next";
import { Skeleton } from "@/components/ui/skeleton";
import { AdminOrderDetail } from "@/features/admin-orders/components/admin-order-detail";

export const metadata: Metadata = { title: "Order details" };

export default async function AdminOrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    // The page reads ?part= from the URL, which needs a Suspense boundary.
    <Suspense fallback={<Skeleton className="h-72 w-full rounded-lg" />}>
      <AdminOrderDetail orderId={id} />
    </Suspense>
  );
}