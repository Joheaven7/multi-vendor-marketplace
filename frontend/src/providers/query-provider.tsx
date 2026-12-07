"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { ApiError, SESSION_EXPIRED_EVENT } from "@/lib/api-client";
import { toast } from "@/store/toast-store";

function SessionExpiryListener() {
  const router = useRouter();
  const queryClient = useQueryClient();

  useEffect(() => {
    const onExpired = () => {
      queryClient.setQueryData(["auth", "me"], null);
      toast.info("Your session ended", "Sign in to continue.");

      const { pathname, search } = window.location;
      if (pathname === "/login" || pathname === "/register") return;

      const returnTo = `${pathname}${search}`;
      router.replace(`/login?expired=1&next=${encodeURIComponent(returnTo)}`);
    };

    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, [queryClient, router]);

  return null;
}

export function QueryProvider({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 60 * 1000,
            refetchOnWindowFocus: false,
            retry: (failureCount, error) => {
              // Don't retry client errors (400-499); retry network/server errors twice.
              if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
                return false;
              }
              return failureCount < 2;
            },
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={client}>
      <SessionExpiryListener />
      {children}
    </QueryClientProvider>
  );
}
