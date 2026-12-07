import type { Metadata } from "next";
import { BecomeSellerView } from "@/features/sellers/components/become-seller-view";

export const metadata: Metadata = {
  title: "Become a seller",
  description: "Apply to open your store and reach customers across Ethiopia.",
  alternates: { canonical: "/become-seller" },
};

export default function BecomeSellerPage() {
  return <BecomeSellerView />;
}