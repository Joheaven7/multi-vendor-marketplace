import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { SettingsForm } from "@/features/admin-settings/components/settings-form";

export const metadata: Metadata = { title: "Settings" };
export const instant = false;

export default function AdminSettingsPage() {
  return (
    <>
      <PageHeader title="Settings" description="The delivery fee and the commission the marketplace takes." />
      <SettingsForm />
    </>
  );
}