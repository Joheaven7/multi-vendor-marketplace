import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { NotificationsView } from "@/features/notifications/components/notifications-view";

export const metadata: Metadata = { title: "Notifications" };

export default function SellerNotificationsPage() {
  return (
    <>
      <PageHeader title="Notifications" description="New orders, low stock and decisions about your store and products." />
      <NotificationsView />
    </>
  );
}