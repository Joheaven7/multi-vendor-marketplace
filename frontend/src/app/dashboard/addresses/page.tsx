import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { AddressBook } from "@/features/addresses/components/address-book";

export const metadata: Metadata = { title: "Addresses" };

export default function AddressesPage() {
  return (
    <>
      <PageHeader title="Addresses" description="Where we deliver your orders." />
      <AddressBook />
    </>
  );
}