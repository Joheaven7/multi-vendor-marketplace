import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { NotificationsView } from "@/features/notifications/components/notifications-view";

export const metadata: Metadata = { title: "Notifications" };

export default function NotificationsPage() {
  return (
    <>
      <PageHeader title="Notifications" description="What happened with your orders and account." />
      <NotificationsView />
    </>
  );
}