import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { WishlistView } from "@/features/wishlist/components/wishlist-view";

export const metadata: Metadata = { title: "Wishlist" };

export default function WishlistPage() {
  return (
    <>
      <PageHeader title="Wishlist" description="Products you saved for later." />
      <WishlistView />
    </>
  );
}