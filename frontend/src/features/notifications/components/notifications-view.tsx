"use client";

import { useState } from "react";
import Link from "next/link";
import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { timeAgo } from "@/lib/time-ago";
import { useMarkAllRead, useMarkRead, useNotifications } from "../hooks";
import { NotificationIcon } from "./notification-icon";

export function NotificationsView() {
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(1);
  const { data, isLoading, isError, isFetching, refetch } = useNotifications({
    unread: unreadOnly || undefined,
    page,
    limit: 15,
  });
  const markRead = useMarkRead();
  const markAll = useMarkAllRead();

  if (isError) return <ErrorState title="Unable to load your notifications" onRetry={() => refetch()} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Filter notifications" className="flex gap-2">
          {[
            { label: "All", value: false },
            { label: "Unread", value: true },
          ].map((tab) => (
            <button
              key={tab.label}
              type="button"
              role="tab"
              aria-selected={unreadOnly === tab.value}
              onClick={() => {
                setUnreadOnly(tab.value);
                setPage(1);
              }}
              className={cn(
                "inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm transition-colors",
                unreadOnly === tab.value
                  ? "border-ink bg-ink text-white"
                  : "border-line-strong bg-surface text-ink hover:border-accent",
              )}
            >
              {tab.label}
              {tab.value && data && data.unreadCount > 0 && (
                <span className="text-xs tabular-nums">{data.unreadCount}</span>
              )}
            </button>
          ))}
        </div>

        <Button
          variant="outline"
          size="sm"
          disabled={!data || data.unreadCount === 0}
          loading={markAll.isPending}
          onClick={() => markAll.mutate()}
        >
          Mark all as read
        </Button>
      </div>

      {isLoading || !data ? (
        <div className="space-y-3" role="status" aria-label="Loading your notifications">
          <Skeleton className="h-20 w-full rounded-lg" />
          <Skeleton className="h-20 w-full rounded-lg" />
          <Skeleton className="h-20 w-full rounded-lg" />
        </div>
      ) : data.items.length === 0 ? (
        <EmptyState
          icon={<Bell />}
          title={unreadOnly ? "Nothing unread" : "No notifications yet"}
          description={
            unreadOnly
              ? "You have read everything."
              : "You will hear about your orders, your store and your products here."
          }
        />
      ) : (
        <>
          <ul
            aria-busy={isFetching}
            className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface shadow-soft"
          >
            {data.items.map((item) => {
              const content = (
                <>
                  <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-canvas text-muted">
                    <NotificationIcon type={item.type} className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-start justify-between gap-3">
                      <span className={cn("text-sm text-ink", !item.read && "font-medium")}>{item.title}</span>
                      <span className="shrink-0 text-xs text-subtle">{timeAgo(item.createdAt)}</span>
                    </span>
                    <span className="mt-0.5 block text-sm text-muted">{item.message}</span>
                  </span>
                  {!item.read && (
                    <>
                      <span className="mt-2 size-2 shrink-0 rounded-full bg-accent" aria-hidden />
                      <span className="sr-only">Unread</span>
                    </>
                  )}
                </>
              );
              const className = cn(
                "flex w-full gap-3 px-5 py-4 text-left transition-colors hover:bg-canvas focus-visible:bg-canvas",
                !item.read && "bg-accent-soft/40",
              );

              return (
                <li key={item.id}>
                  {item.link ? (
                    <Link href={item.link} onClick={() => !item.read && markRead.mutate(item.id)} className={className}>
                      {content}
                    </Link>
                  ) : (
                    <button type="button" onClick={() => !item.read && markRead.mutate(item.id)} className={className}>
                      {content}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>

          {data.pagination.totalPages > 1 && (
            <nav aria-label="Pages of notifications" className="flex items-center justify-between gap-4">
              <Button variant="outline" size="sm" disabled={page <= 1 || isFetching} onClick={() => setPage(page - 1)}>
                Previous
              </Button>
              <p className="text-sm text-muted">
                Page {data.pagination.page} of {data.pagination.totalPages}
              </p>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= data.pagination.totalPages || isFetching}
                onClick={() => setPage(page + 1)}
              >
                Next
              </Button>
            </nav>
          )}
        </>
      )}

      <p className="text-xs text-muted">Notifications are kept for 90 days.</p>
    </div>
  );
}