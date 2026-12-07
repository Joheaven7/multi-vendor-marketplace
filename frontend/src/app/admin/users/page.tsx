import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { UserAdminList } from "@/features/admin-users/components/user-admin-list";

export const metadata: Metadata = { title: "Users" };

export default function AdminUsersPage() {
  return (
    <>
      <PageHeader title="Users" description="Browse accounts and manage access for customers and sellers." />
      <UserAdminList />
    </>
  );
}
