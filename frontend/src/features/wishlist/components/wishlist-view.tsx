"use client";

import { useState } from "react";
import Link from "next/link";
import { Heart } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrentUser } from "@/features/auth/hooks";
import { ProductCard } from "@/features/storefront/components/product-card";
import { toast } from "@/store/toast-store";
import { useToggleWishlist, useWishlist } from "../hooks";

export function WishlistView() {
  const { data: user } = useCurrentUser();
  const [page, setPage] = useState(1);
  const { data, isLoading, isError, isFetching, refetch } = useWishlist(page);
  const toggle = useToggleWishlist();

  if (user?.role === "ADMIN") {
    return (
      <EmptyState
        icon={<Heart />}
        title="Admin accounts have no wishlist"
        description="Wishlists belong to customer and seller accounts."
      />
    );
  }
  if (isError) return <ErrorState title="Unable to load your wishlist" onRetry={() => refetch()} />;

  if (isLoading || !data) {
    return (
      <div className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-4" role="status" aria-label="Loading your wishlist">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="aspect-[4/5] w-full rounded-lg" />
        ))}
      </div>
    );
  }

  if (data.items.length === 0) {
    return (
      <EmptyState
        icon={<Heart />}
        title="Your wishlist is empty"
        description="Tap the heart on a product to keep it here for later."
        action={
          <Link href="/shop" className={buttonVariants()}>
            Browse the shop
          </Link>
        }
      />
    );
  }

  const removeUnavailable = async (productId: string) => {
    try {
      await toggle.mutateAsync({ productId, save: false });
      toast.success("Removed from your wishlist");
    } catch (error) {
      toast.error("Could not remove it", error instanceof Error ? error.message : undefined);
    }
  };

  const { pagination } = data;

  return (
    <div className="space-y-8">
      <p className="text-sm text-muted">
        {pagination.total} saved {pagination.total === 1 ? "product" : "products"}
      </p>

      <ul
        aria-busy={isFetching}
        className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-4"
      >
        {data.items.map((item) => (
          <li key={item.productId}>
            {item.available && item.product ? (
              <ProductCard product={item.product} />
            ) : (
              <div className="flex aspect-[4/5] flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-line-strong bg-canvas p-4 text-center">
                <p className="text-sm font-medium text-ink">No longer available</p>
                <p className="text-xs text-muted">This product is not on sale any more.</p>
                <Button
                  size="sm"
                  variant="outline"
                  loading={toggle.isPending && toggle.variables?.productId === item.productId}
                  onClick={() => removeUnavailable(item.productId)}
                >
                  Remove
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>

      {pagination.totalPages > 1 && (
        <nav aria-label="Pages of your wishlist" className="flex items-center justify-between gap-4">
          <Button variant="outline" size="sm" disabled={page <= 1 || isFetching} onClick={() => setPage(page - 1)}>
            Previous
          </Button>
          <p className="text-sm text-muted">
            Page {pagination.page} of {pagination.totalPages}
          </p>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= pagination.totalPages || isFetching}
            onClick={() => setPage(page + 1)}
          >
            Next
          </Button>
        </nav>
      )}
    </div>
  );
}