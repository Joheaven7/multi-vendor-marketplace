import type { Metadata } from "next";
import { SellerOrderDetail } from "@/features/seller-orders/components/seller-order-detail";

export const metadata: Metadata = { title: "Order details" };

export default async function SellerOrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <SellerOrderDetail id={id} />;
}