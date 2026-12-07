"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Pagination } from "@/components/ui/pagination";
import { Select } from "@/components/ui/select";
import { StatusBadge } from "@/components/ui/status-badge";
import { DataTable, type Column } from "@/components/ui/table";
import { Tabs } from "@/components/ui/tabs";
import { useCurrentUser } from "@/features/auth/hooks";
import type { Role, UserStatus } from "@/features/auth/types";
import { formatDate } from "@/lib/format";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import { toast } from "@/store/toast-store";
import { useAdminUsers, useUserAction } from "../hooks";
import type { AdminUser, UserAction } from "../types";

const PAGE_SIZE = 12;

type RoleFilter = "ALL" | Role;
type StatusFilter = "ALL" | UserStatus;

const ROLE_TABS: { id: RoleFilter; label: string }[] = [
  { id: "ALL", label: "All roles" },
  { id: "CUSTOMER", label: "Customers" },
  { id: "SELLER", label: "Sellers" },
  { id: "ADMIN", label: "Admins" },
];

const ROLE_LABELS: Record<Role, string> = {
  CUSTOMER: "Customer",
  SELLER: "Seller",
  ADMIN: "Admin",
};

/** Admin user accounts list with role/status filters and suspend/reactivate actions. */
export function UserAdminList() {
  const { data: currentUser } = useCurrentUser();
  const [role, setRole] = useState<RoleFilter>("ALL");
  const [status, setStatus] = useState<StatusFilter>("ALL");
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [pending, setPending] = useState<{ user: AdminUser; action: UserAction } | null>(null);

  const debouncedSearch = useDebouncedValue(search.trim());
  const query = useAdminUsers({
    role: role === "ALL" ? undefined : role,
    status: status === "ALL" ? undefined : status,
    search: debouncedSearch || undefined,
    page,
    limit: PAGE_SIZE,
  });
  const userAction = useUserAction();

  const runAction = async () => {
    if (!pending) return;
    const { user, action } = pending;
    try {
      await userAction.mutateAsync({ id: user.id, action });
      toast.success(
        action === "suspend" ? "Account suspended" : "Account reactivated",
        `${user.name} (${user.email})`,
      );
      setPending(null);
    } catch (error) {
      toast.error("Action failed", error instanceof Error ? error.message : undefined);
    }
  };

  const columns: Column<AdminUser>[] = [
    {
      key: "user",
      header: "Account",
      cell: (u) => (
        <div>
          <p className="font-medium text-ink">{u.name}</p>
          <p className="text-xs text-muted">{u.email}</p>
        </div>
      ),
    },
    {
      key: "role",
      header: "Role",
      cell: (u) => <Badge variant={u.role === "ADMIN" ? "accent" : "neutral"}>{ROLE_LABELS[u.role]}</Badge>,
    },
    {
      key: "status",
      header: "Status",
      cell: (u) => <StatusBadge status={u.status} />,
    },
    {
      key: "joined",
      header: "Joined",
      cell: (u) => formatDate(u.createdAt),
    },
    {
      key: "actions",
      header: "",
      align: "right",
      cell: (u) => {
        if (u.role === "ADMIN" || u.id === currentUser?.id) {
          return <span className="text-xs text-muted">Protected</span>;
        }
        return u.status === "ACTIVE" ? (
          <Button
            size="sm"
            variant="outline"
            onClick={() => setPending({ user: u, action: "suspend" })}
          >
            Suspend
          </Button>
        ) : (
          <Button
            size="sm"
            variant="outline"
            onClick={() => setPending({ user: u, action: "reactivate" })}
          >
            Reactivate
          </Button>
        );
      },
    },
  ];

  const totalPages = query.data?.pagination.totalPages ?? 1;
  const total = query.data?.pagination.total ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <Tabs
          className="min-w-0 flex-1"
          tabs={ROLE_TABS}
          value={role}
          onValueChange={(id) => {
            setRole(id as RoleFilter);
            setPage(1);
          }}
        />
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="sm:w-44">
            <label htmlFor="user-status-filter" className="sr-only">
              Filter by status
            </label>
            <Select
              id="user-status-filter"
              value={status}
              onChange={(event) => {
                setStatus(event.target.value as StatusFilter);
                setPage(1);
              }}
              className="h-11"
            >
              <option value="ALL">All statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="SUSPENDED">Suspended</option>
            </Select>
          </div>
          <div className="relative sm:w-64">
            <label htmlFor="user-search" className="sr-only">
              Search users
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted"
              aria-hidden
            />
            <input
              id="user-search"
              type="search"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Search name or email"
              className="h-11 w-full rounded-md border border-line-strong bg-surface pl-9 pr-3 text-base text-ink placeholder:text-subtle focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/30"
            />
          </div>
        </div>
      </div>

      <DataTable
        columns={columns}
        rows={query.data?.items ?? []}
        getRowKey={(u) => u.id}
        loading={query.isLoading}
        error={query.isError}
        onRetry={() => query.refetch()}
        emptyTitle={debouncedSearch ? "No accounts match your search" : "No accounts found"}
        emptyDescription={
          debouncedSearch
            ? "Try a different name or email address."
            : "Try clearing a filter to see more accounts."
        }
      />

      {!query.isError && total > 0 && (
        <div className="flex flex-col items-center gap-3">
          <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
          <p className="text-xs text-muted">
            {total} {total === 1 ? "account" : "accounts"}
          </p>
        </div>
      )}

      <ConfirmDialog
        open={!!pending}
        onClose={() => setPending(null)}
        onConfirm={runAction}
        loading={userAction.isPending}
        variant={pending?.action === "suspend" ? "danger" : "primary"}
        title={
          pending?.action === "suspend"
            ? `Suspend ${pending.user.name}?`
            : `Reactivate ${pending?.user.name}?`
        }
        description={
          pending?.action === "suspend"
            ? "They will be signed out of all devices and unable to sign in until reactivated."
            : "They will be able to sign in to their account again."
        }
        confirmLabel={pending?.action === "suspend" ? "Suspend account" : "Reactivate"}
      />
    </div>
  );
}
