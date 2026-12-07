import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { CommissionsView } from "@/features/admin-commissions/components/commissions-view";

export const metadata: Metadata = { title: "Commissions" };

export default function AdminCommissionsPage() {
  return (
    <>
      <PageHeader title="Commissions" description="What the marketplace earns from each seller order." />
      <CommissionsView />
    </>
  );
}