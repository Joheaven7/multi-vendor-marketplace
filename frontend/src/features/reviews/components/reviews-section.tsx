"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Star } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Rating } from "@/components/ui/rating";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrentUser } from "@/features/auth/hooks";
import { toast } from "@/store/toast-store";
import { useDeleteReview, useMyReview, useProductReviews } from "../hooks";
import type { ReviewSort, ReviewSummary } from "../types";
import { ReviewCard } from "./review-card";
import { ReviewForm } from "./review-form";

const SORT_LABELS: Record<ReviewSort, string> = {
  newest: "Newest first",
  highest: "Highest rated",
  lowest: "Lowest rated",
};

function Summary({ summary }: { summary: ReviewSummary }) {
  if (summary.count === 0) {
    return <p className="text-sm text-muted">No reviews yet. Be the first once you have received this product.</p>;
  }

  return (
    <div>
      <p className="font-display text-5xl text-ink">{summary.average.toFixed(1)}</p>
      <Rating value={summary.average} size="md" className="mt-2" />
      <p className="mt-1 text-sm text-muted">
        Based on {summary.count} {summary.count === 1 ? "review" : "reviews"}
      </p>

      <dl className="mt-4 space-y-1.5" aria-label="Reviews by rating">
        {([5, 4, 3, 2, 1] as const).map((stars) => {
          const count = summary.distribution[stars];
          const percent = summary.count > 0 ? (count / summary.count) * 100 : 0;
          return (
            <div key={stars} className="flex items-center gap-2 text-xs">
              <dt className="flex w-9 shrink-0 items-center gap-0.5 text-muted">
                {stars}
                <Star className="size-3" aria-hidden />
                <span className="sr-only"> stars</span>
              </dt>
              <dd className="flex flex-1 items-center gap-2">
                <span className="h-2 flex-1 overflow-hidden rounded-full bg-canvas" aria-hidden>
                  <span className="block h-full rounded-full bg-accent" style={{ width: `${percent}%` }} />
                </span>
                <span className="w-6 text-right tabular-nums text-muted">{count}</span>
              </dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}

/** The person's own review, or the way to write one. The server decides which applies. */
function YourReview({ productId }: { productId: string }) {
  const pathname = usePathname();
  const { data: user, isLoading: userLoading } = useCurrentUser();
  const { data: state, isLoading } = useMyReview(productId);
  const remove = useDeleteReview();
  const [writing, setWriting] = useState(false);
  const [deleting, setDeleting] = useState(false);

  if (userLoading) return null;

  if (!user) {
    return (
      <p className="text-sm text-muted">
        <Link
          href={`/login?next=${encodeURIComponent(`${pathname}#reviews`)}`}
          className="font-medium text-accent hover:text-accent-hover"
        >
          Sign in
        </Link>{" "}
        to review products you have received.
      </p>
    );
  }
  if (user.role === "ADMIN") return null;
  if (isLoading || !state) return <Skeleton className="h-16 w-full rounded-md" />;

  const confirmDelete = async () => {
    if (!state.review) return;
    try {
      await remove.mutateAsync(state.review.id);
      toast.success("Review deleted");
    } catch (error) {
      toast.error("Could not delete your review", error instanceof Error ? error.message : undefined);
    }
    setDeleting(false);
  };

  if (state.review) {
    const review = state.review;

    if (writing) {
      return <ReviewForm productId={productId} existing={review} onDone={() => setWriting(false)} />;
    }
    return (
      <div className="rounded-lg border border-line bg-surface p-5 shadow-soft">
        <h3 className="text-sm font-medium text-ink">Your review</h3>
        {review.hidden && (
          <Alert variant="warning" className="mt-3">
            The marketplace team hid this review{review.hiddenReason ? `: ${review.hiddenReason}` : "."} It is not shown
            to other shoppers.
          </Alert>
        )}
        <div className="divide-y divide-line">
          <ReviewCard review={review} />
        </div>
        <div className="flex flex-wrap gap-3">
          {!review.hidden && (
            <Button size="sm" variant="outline" onClick={() => setWriting(true)}>
              Edit
            </Button>
          )}
          <Button size="sm" variant="ghost" className="text-muted hover:text-danger" onClick={() => setDeleting(true)}>
            Delete
          </Button>
        </div>

        <ConfirmDialog
          open={deleting}
          onClose={() => setDeleting(false)}
          onConfirm={confirmDelete}
          loading={remove.isPending}
          variant="danger"
          title="Delete your review?"
          description="It will no longer count towards this product's rating. You can write a new one later."
          confirmLabel="Delete"
        />
      </div>
    );
  }

  if (state.canReview) {
    return writing ? (
      <ReviewForm productId={productId} onDone={() => setWriting(false)} />
    ) : (
      <div className="rounded-lg border border-line bg-surface p-5 shadow-soft">
        <p className="text-sm text-ink">You received this product. How was it?</p>
        <Button className="mt-3" onClick={() => setWriting(true)}>
          Write a review
        </Button>
      </div>
    );
  }

  return <p className="text-sm text-muted">Only customers who have received this product can review it.</p>;
}

export function ReviewsSection({ productId, slug }: { productId: string; slug: string }) {
  const [sort, setSort] = useState<ReviewSort>("newest");
  const [page, setPage] = useState(1);
  const { data, isLoading, isError, isFetching, refetch } = useProductReviews(slug, sort, page);

  // Arriving from "Review this product" in an order: the page loads first, then jumps here.
  useEffect(() => {
    if (window.location.hash === "#reviews") document.getElementById("reviews")?.scrollIntoView();
  }, []);

  return (
    <section id="reviews" aria-labelledby="reviews-heading" className="mt-20 scroll-mt-24">
      <h2 id="reviews-heading" className="font-display text-2xl text-ink">
        Customer reviews
      </h2>

      <div className="mt-6 grid gap-10 lg:grid-cols-[18rem_1fr]">
        <div className="space-y-8">
          {data ? <Summary summary={data.summary} /> : <Skeleton className="h-40 w-full rounded-md" />}
          <YourReview productId={productId} />
        </div>

        <div>
          {isError ? (
            <Alert variant="error">
              Reviews could not be loaded.{" "}
              <button type="button" onClick={() => refetch()} className="font-medium underline underline-offset-2">
                Try again
              </button>
            </Alert>
          ) : isLoading || !data ? (
            <div className="space-y-4" role="status" aria-label="Loading reviews">
              <Skeleton className="h-24 w-full rounded-md" />
              <Skeleton className="h-24 w-full rounded-md" />
            </div>
          ) : data.items.length === 0 ? (
            <p className="rounded-lg border border-dashed border-line-strong px-4 py-10 text-center text-sm text-muted">
              Nobody has reviewed this product yet.
            </p>
          ) : (
            <>
              <div className="flex items-center justify-between gap-4 border-b border-line pb-3">
                <p className="text-sm text-muted">
                  {data.summary.count} {data.summary.count === 1 ? "review" : "reviews"}
                </p>
                <label className="flex items-center gap-2 text-sm text-muted">
                  Sort by
                  <select
                    value={sort}
                    onChange={(event) => {
                      setSort(event.target.value as ReviewSort);
                      setPage(1);
                    }}
                    className="h-10 rounded-md border border-line-strong bg-surface px-2 text-sm text-ink focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/30"
                  >
                    {(Object.keys(SORT_LABELS) as ReviewSort[]).map((value) => (
                      <option key={value} value={value}>
                        {SORT_LABELS[value]}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <ul className="divide-y divide-line" aria-busy={isFetching}>
                {data.items.map((review) => (
                  <li key={review.id}>
                    <ReviewCard review={review} />
                  </li>
                ))}
              </ul>

              {data.pagination.totalPages > 1 && (
                <nav aria-label="Pages of reviews" className="mt-4 flex items-center justify-between gap-4">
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
        </div>
      </div>
    </section>
  );
}