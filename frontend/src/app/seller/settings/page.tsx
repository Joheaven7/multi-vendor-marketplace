import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { SellerSettingsForm } from "@/features/seller-profile/components/settings-form";

export const metadata: Metadata = { title: "Settings" };

export default function SellerSettingsPage() {
  return (
    <>
      <PageHeader title="Settings" description="Your business and contact details." />
      <SellerSettingsForm />
    </>
  );
}