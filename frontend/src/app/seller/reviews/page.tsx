import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { SellerReviewsView } from "@/features/reviews/components/seller-reviews-view";

export const metadata: Metadata = { title: "Reviews" };

export default function SellerReviewsPage() {
  return (
    <>
      <PageHeader title="Reviews" description="What customers say about your products. Answer them in public." />
      <SellerReviewsView />
    </>
  );
}