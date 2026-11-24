"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Modal } from "@/components/ui/modal";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { toast } from "@/store/toast-store";
import { useAdminReviews, useSetReviewVisibility } from "../hooks";
import type { AdminReview } from "../types";
import { ReviewCard } from "./review-card";

const MIN_REASON = 3;
const MAX_REASON = 300;

const FILTERS: { label: string; hidden: boolean | undefined }[] = [
  { label: "All", hidden: undefined },
  { label: "Visible", hidden: false },
  { label: "Hidden", hidden: true },
];

export function AdminReviewsView() {
  const reasonId = useId();
  const [hidden, setHidden] = useState<boolean | undefined>(undefined);
  const [rating, setRating] = useState(0);
  const [page, setPage] = useState(1);
  const [hiding, setHiding] = useState<AdminReview | null>(null);
  const [reason, setReason] = useState("");

  const { data, isLoading, isError, isFetching, refetch } = useAdminReviews({
    hidden,
    rating: rating || undefined,
    page,
  });
  const setVisibility = useSetReviewVisibility();

  if (isError) return <ErrorState title="Unable to load reviews" onRetry={() => refetch()} />;

  const apply = async (review: AdminReview, hide: boolean, text?: string) => {
    try {
      await setVisibility.mutateAsync({ reviewId: review.id, hidden: hide, reason: text?.trim() });
      toast.success(hide ? "Review hidden" : "Review shown again");
    } catch (error) {
      toast.error("Could not change the review", error instanceof Error ? error.message : undefined);
    }
    setHiding(null);
    setReason("");
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <div role="tablist" aria-label="Filter reviews" className="flex gap-2">
          {FILTERS.map((filter) => (
            <button
              key={filter.label}
              type="button"
              role="tab"
              aria-selected={hidden === filter.hidden}
              onClick={() => {
                setHidden(filter.hidden);
                setPage(1);
              }}
              className={cn(
                "rounded-full border px-3.5 py-1.5 text-sm transition-colors",
                hidden === filter.hidden
                  ? "border-ink bg-ink text-white"
                  : "border-line-strong bg-surface text-ink hover:border-accent",
              )}
            >
              {filter.label}
            </button>
          ))}
        </div>

        <label className="flex items-center gap-2 text-sm text-muted">
          Rating
          <select
            value={rating}
            onChange={(event) => {
              setRating(Number(event.target.value));
              setPage(1);
            }}
            className="h-10 rounded-md border border-line-strong bg-surface px-2 text-sm text-ink focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/30"
          >
            <option value={0}>All</option>
            {[1, 2, 3, 4, 5].map((stars) => (
              <option key={stars} value={stars}>
                {stars} {stars === 1 ? "star" : "stars"}
              </option>
            ))}
          </select>
        </label>
      </div>

      {isLoading || !data ? (
        <div className="space-y-4" role="status" aria-label="Loading reviews">
          <Skeleton className="h-32 w-full rounded-lg" />
          <Skeleton className="h-32 w-full rounded-lg" />
        </div>
      ) : data.items.length === 0 ? (
        <EmptyState icon={<MessageSquare />} title="No reviews match" description="Reviews appear here as customers write them." />
      ) : (
        <>
          <ul className="space-y-4" aria-busy={isFetching}>
            {data.items.map((review) => (
              <li
                key={review.id}
                className={cn(
                  "rounded-lg border bg-surface px-5 shadow-soft",
                  review.hidden ? "border-danger/30" : "border-line",
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line py-3 text-sm">
                  {review.product ? (
                    <Link href={`/product/${review.product.slug}#reviews`} className="font-medium text-ink hover:text-accent">
                      {review.product.name}
                    </Link>
                  ) : (
                    <span className="text-muted">Deleted product</span>
                  )}
                  <span className="text-xs text-muted">
                    {review.author ? `${review.author.name} · ${review.author.email}` : "Unknown author"}
                  </span>
                </div>

                <ReviewCard
                  review={review}
                  footer={
                    <div className="mt-3">
                      {review.hidden && (
                        <p className="mb-2 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
                          Hidden{review.hiddenReason ? `: ${review.hiddenReason}` : ""}
                        </p>
                      )}
                      {review.hidden ? (
                        <Button
                          size="sm"
                          variant="outline"
                          loading={setVisibility.isPending && setVisibility.variables?.reviewId === review.id}
                          onClick={() => apply(review, false)}
                        >
                          Show again
                        </Button>
                      ) : (
                        <Button size="sm" variant="outline" onClick={() => setHiding(review)}>
                          Hide…
                        </Button>
                      )}
                    </div>
                  }
                />
              </li>
            ))}
          </ul>

          {data.pagination.totalPages > 1 && (
            <nav aria-label="Pages of reviews" className="flex items-center justify-between gap-4">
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

      {hiding && (
        <Modal
          open
          onClose={() => setHiding(null)}
          title="Hide this review?"
          footer={
            <>
              <Button variant="outline" onClick={() => setHiding(null)} disabled={setVisibility.isPending}>
                Keep it visible
              </Button>
              <Button
                variant="danger"
                loading={setVisibility.isPending}
                disabled={reason.trim().length < MIN_REASON}
                onClick={() => apply(hiding, true, reason)}
              >
                Hide review
              </Button>
            </>
          }
        >
          <div className="space-y-4 text-sm">
            <p className="text-ink">
              It disappears from the product page and no longer counts towards the rating. The author is told the
              reason and can still delete it.
            </p>
            <div>
              <label htmlFor={reasonId} className="font-medium text-ink">
                Reason (required)
              </label>
              <textarea
                id={reasonId}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                maxLength={MAX_REASON}
                rows={3}
                required
                placeholder="For example: contains a phone number"
                className="mt-2 w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-base text-ink placeholder:text-subtle focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/30"
              />
              <p className="mt-1 text-xs text-muted">
                {reason.length}/{MAX_REASON}
              </p>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}