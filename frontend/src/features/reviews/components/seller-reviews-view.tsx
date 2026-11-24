"use client";

import { useId, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ImageIcon, MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { isStoreInactive } from "@/features/seller-orders/hooks";
import { cn } from "@/lib/utils";
import { toast } from "@/store/toast-store";
import { useReplyToReview, useSellerReviews } from "../hooks";
import type { SellerReview } from "../types";
import { ReviewCard } from "./review-card";

const MAX_REPLY = 500;

/** The seller's answer to one review. One reply per review: sending again replaces it. */
function ReplyBox({ review }: { review: SellerReview }) {
  const id = useId();
  const reply = useReplyToReview();
  const [editing, setEditing] = useState(!review.reply);
  const [text, setText] = useState(review.reply?.text ?? "");

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!text.trim()) return;
    try {
      await reply.mutateAsync({ reviewId: review.id, text: text.trim() });
      toast.success("Reply sent", "Shoppers can see it under the review.");
      setEditing(false);
    } catch (error) {
      toast.error("Could not send your reply", error instanceof Error ? error.message : undefined);
    }
  };

  if (!editing) {
    return (
      <Button size="sm" variant="outline" className="mt-3" onClick={() => setEditing(true)}>
        Edit reply
      </Button>
    );
  }

  return (
    <form onSubmit={send} className="mt-3">
      <label htmlFor={id} className="text-sm font-medium text-ink">
        Your reply
      </label>
      <textarea
        id={id}
        value={text}
        onChange={(event) => setText(event.target.value)}
        maxLength={MAX_REPLY}
        rows={3}
        placeholder="Thank the customer, or explain how you will put things right"
        className="mt-2 w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-base text-ink placeholder:text-subtle focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/30"
      />
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <Button type="submit" size="sm" loading={reply.isPending} disabled={!text.trim()}>
          {review.reply ? "Update reply" : "Send reply"}
        </Button>
        {review.reply && (
          <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>
            Cancel
          </Button>
        )}
        <span className="text-xs text-muted">
          {text.length}/{MAX_REPLY}
        </span>
      </div>
    </form>
  );
}

export function SellerReviewsView() {
  const [unanswered, setUnanswered] = useState(false);
  const [rating, setRating] = useState(0);
  const [page, setPage] = useState(1);
  const { data, isLoading, isError, error, isFetching, refetch } = useSellerReviews({
    unanswered: unanswered || undefined,
    rating: rating || undefined,
    page,
  });

  if (isStoreInactive(error)) {
    return (
      <EmptyState
        icon={<MessageSquare />}
        title="Your store is not active"
        description="You can read and answer reviews once your store is approved and active."
      />
    );
  }
  if (isError) return <ErrorState title="Unable to load your reviews" onRetry={() => refetch()} />;

  const filtering = unanswered || rating > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <div role="tablist" aria-label="Filter reviews" className="flex gap-2">
          {[
            { label: "All", value: false },
            { label: "Needs a reply", value: true },
          ].map((tab) => (
            <button
              key={tab.label}
              type="button"
              role="tab"
              aria-selected={unanswered === tab.value}
              onClick={() => {
                setUnanswered(tab.value);
                setPage(1);
              }}
              className={cn(
                "rounded-full border px-3.5 py-1.5 text-sm transition-colors",
                unanswered === tab.value
                  ? "border-ink bg-ink text-white"
                  : "border-line-strong bg-surface text-ink hover:border-accent",
              )}
            >
              {tab.label}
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
            {[5, 4, 3, 2, 1].map((stars) => (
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
        <EmptyState
          icon={<MessageSquare />}
          title={filtering ? "No reviews match" : "No reviews yet"}
          description={
            filtering
              ? "Try another filter."
              : "When a customer who received one of your products reviews it, it appears here."
          }
        />
      ) : (
        <>
          <ul className="space-y-4" aria-busy={isFetching}>
            {data.items.map((review) => (
              <li key={review.id} className="rounded-lg border border-line bg-surface px-5 shadow-soft">
                {review.product && (
                  <div className="flex items-center gap-3 border-b border-line py-4">
                    <span className="relative block size-12 shrink-0 overflow-hidden rounded-md border border-line bg-canvas">
                      {review.product.image ? (
                        <Image src={review.product.image} alt="" fill sizes="48px" className="object-cover" />
                      ) : (
                        <span className="flex size-full items-center justify-center text-subtle" aria-hidden>
                          <ImageIcon className="size-4" />
                        </span>
                      )}
                    </span>
                    <Link
                      href={`/product/${review.product.slug}#reviews`}
                      className="min-w-0 truncate text-sm font-medium text-ink hover:text-accent"
                    >
                      {review.product.name}
                    </Link>
                  </div>
                )}
                <ReviewCard review={review} footer={<ReplyBox key={review.reply?.repliedAt ?? "new"} review={review} />} />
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
    </div>
  );
}