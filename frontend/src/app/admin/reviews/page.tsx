import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { AdminReviewsView } from "@/features/reviews/components/admin-reviews-view";

export const metadata: Metadata = { title: "Reviews" };

export default function AdminReviewsPage() {
  return (
    <>
      <PageHeader title="Reviews" description="Every review. Hide the ones that break the rules." />
      <AdminReviewsView />
    </>
  );
}