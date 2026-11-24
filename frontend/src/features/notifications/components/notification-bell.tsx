"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { Bell } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrentUser } from "@/features/auth/hooks";
import { cn } from "@/lib/utils";
import { timeAgo } from "@/lib/time-ago";
import { useMarkAllRead, useMarkRead, useNotifications, useUnreadCount } from "../hooks";
import { NotificationIcon } from "./notification-icon";

/** Everyone has an inbox, but each role sees it inside its own area. */
export function notificationsHref(role: string | undefined) {
  if (role === "SELLER") return "/seller/notifications";
  if (role === "ADMIN") return "/admin/notifications";
  return "/dashboard/notifications";
}

export function NotificationBell() {
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  const { data: user } = useCurrentUser();
  const { data: unread = 0 } = useUnreadCount();
  // The list is only fetched while the panel is open.
  const { data, isLoading, isError } = useNotifications({ page: 1, limit: 8 }, { enabled: open });
  const markRead = useMarkRead();
  const markAll = useMarkAllRead();

  // Close on a click outside, and on Escape (focus returns to the bell).
  useEffect(() => {
    if (!open) return;

    const onPointer = (event: MouseEvent) => {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={container} className="relative">
      <button
        ref={button}
        type="button"
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "relative")}
      >
        <Bell className="size-5" />
        {unread > 0 && (
          <span
            aria-hidden
            className="absolute right-1 top-1 flex min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-semibold leading-4 text-on-accent"
          >
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-label="Notifications"
          className="fixed inset-x-2 top-[4.25rem] z-50 overflow-hidden rounded-lg border border-line bg-surface shadow-lg sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[24rem]"
        >
          <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
            <h2 className="text-sm font-medium text-ink">Notifications</h2>
            <button
              type="button"
              disabled={unread === 0 || markAll.isPending}
              onClick={() => markAll.mutate()}
              className="text-xs font-medium text-accent hover:text-accent-hover disabled:text-subtle"
            >
              Mark all as read
            </button>
          </div>

          <div className="max-h-[26rem] overflow-y-auto">
            {isLoading ? (
              <div className="space-y-3 p-4" role="status" aria-label="Loading notifications">
                <Skeleton className="h-12 w-full rounded-md" />
                <Skeleton className="h-12 w-full rounded-md" />
              </div>
            ) : isError ? (
              <p className="p-6 text-center text-sm text-danger">Notifications could not be loaded.</p>
            ) : !data || data.items.length === 0 ? (
              <p className="p-8 text-center text-sm text-muted">You are all caught up.</p>
            ) : (
              <ul className="divide-y divide-line">
                {data.items.map((item) => (
                  <li key={item.id}>
                    <Link
                      href={item.link ?? notificationsHref(user?.role)}
                      onClick={() => {
                        if (!item.read) markRead.mutate(item.id);
                        setOpen(false);
                      }}
                      className={cn(
                        "flex gap-3 px-4 py-3 transition-colors hover:bg-canvas focus-visible:bg-canvas",
                        !item.read && "bg-accent-soft/40",
                      )}
                    >
                      <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-canvas text-muted">
                        <NotificationIcon type={item.type} className="size-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-start justify-between gap-2">
                          <span className={cn("text-sm text-ink", !item.read && "font-medium")}>{item.title}</span>
                          {!item.read && (
                            <>
                              <span className="mt-1.5 size-2 shrink-0 rounded-full bg-accent" aria-hidden />
                              <span className="sr-only">Unread</span>
                            </>
                          )}
                        </span>
                        <span className="mt-0.5 line-clamp-2 block text-xs text-muted">{item.message}</span>
                        <span className="mt-1 block text-xs text-subtle">{timeAgo(item.createdAt)}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="border-t border-line px-4 py-2.5 text-center">
            <Link
              href={notificationsHref(user?.role)}
              onClick={() => setOpen(false)}
              className="text-sm font-medium text-accent hover:text-accent-hover"
            >
              See all notifications
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}