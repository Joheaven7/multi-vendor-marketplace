import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { OrderList } from "@/features/orders/components/order-list";

export const metadata: Metadata = { title: "My orders" };

export default function OrdersPage() {
  return (
    <>
      <PageHeader title="My orders" description="Follow your orders from every seller." />
      <OrderList />
    </>
  );
}