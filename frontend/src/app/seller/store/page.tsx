import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { StoreForm } from "@/features/seller-profile/components/store-form";

export const metadata: Metadata = { title: "Store" };

export default function SellerStorePage() {
  return (
    <>
      <PageHeader title="Store" description="How your store appears to customers." />
      <StoreForm />
    </>
  );
}