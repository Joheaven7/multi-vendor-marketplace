import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { AdminOverview } from "@/features/admin-dashboard/components/admin-overview";

export const metadata: Metadata = { title: "Admin overview" };

export default function AdminOverviewPage() {
  return (
    <>
      <PageHeader title="Overview" description="How the marketplace is doing, and what needs an admin." />
      <AdminOverview />
    </>
  );
}