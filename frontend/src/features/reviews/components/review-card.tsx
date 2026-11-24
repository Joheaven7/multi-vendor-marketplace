import type { ReactNode } from "react";
import { Rating } from "@/components/ui/rating";
import { formatDate } from "@/features/orders/format";
import type { PublicReview } from "../types";

type ReviewCardProps = {
  review: PublicReview;
  /** Buttons or a form shown under the review (for example "Edit" or a reply box). */
  footer?: ReactNode;
};

/** One review. The texts are shown as plain text: React never treats them as HTML. */
export function ReviewCard({ review, footer }: ReviewCardProps) {
  return (
    <article className="py-6">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Rating value={review.rating} />
        {review.title && <h3 className="text-sm font-medium text-ink">{review.title}</h3>}
      </div>

      {review.comment && (
        <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-ink">{review.comment}</p>
      )}

      <p className="mt-2 text-xs text-muted">
        {review.reviewerName} · {formatDate(review.createdAt)}
        {review.editedAt && " (edited)"} · <span className="text-success">Verified purchase</span>
      </p>

      {review.reply && (
        <div className="mt-3 rounded-md bg-canvas p-3 text-sm">
          <p className="font-medium text-ink">Reply from {review.reply.storeName}</p>
          <p className="mt-1 whitespace-pre-line text-muted">{review.reply.text}</p>
        </div>
      )}

      {footer}
    </article>
  );
}