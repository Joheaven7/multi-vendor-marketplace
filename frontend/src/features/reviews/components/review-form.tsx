"use client";

import { useId, useState } from "react";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/store/toast-store";
import { useSaveReview } from "../hooks";
import type { OwnReview } from "../types";
import { StarInput } from "./star-input";

type ReviewFormProps = {
  productId: string;
  /** Present when editing. */
  existing?: OwnReview;
  onDone: () => void;
};

const MAX_COMMENT = 1000;

export function ReviewForm({ productId, existing, onDone }: ReviewFormProps) {
  const commentId = useId();
  const save = useSaveReview();

  const [rating, setRating] = useState(existing?.rating ?? 0);
  const [title, setTitle] = useState(existing?.title ?? "");
  const [comment, setComment] = useState(existing?.comment ?? "");
  const [error, setError] = useState<string | null>(null);
  const [submitCount, setSubmitCount] = useState(0);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setSubmitCount((c) => c + 1);

    if (rating < 1) {
      setError("Choose a rating from 1 to 5 stars.");
      return;
    }

    try {
      await save.mutateAsync({
        productId,
        existingId: existing?.id,
        input: { rating, title: title.trim() || undefined, comment: comment.trim() || undefined },
      });
      toast.success(existing ? "Review updated" : "Thank you for your review");
      onDone();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Your review could not be saved.");
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <FormErrorSummary error={error} submitCount={submitCount} />

      <div>
        <p className="mb-1 text-sm font-medium text-ink">Your rating</p>
        <StarInput value={rating} onChange={setRating} />
      </div>

      <Input
        label="Title (optional)"
        value={title}
        maxLength={100}
        onChange={(event) => setTitle(event.target.value)}
      />

      <div>
        <label htmlFor={commentId} className="text-sm font-medium text-ink">
          Your review (optional)
        </label>
        <textarea
          id={commentId}
          value={comment}
          onChange={(event) => setComment(event.target.value)}
          maxLength={MAX_COMMENT}
          rows={4}
          placeholder="What did you like or dislike? How was the quality and the fit?"
          className="mt-2 w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-base text-ink placeholder:text-subtle focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/30"
        />
        <p className="mt-1 text-xs text-muted">
          {comment.length}/{MAX_COMMENT}. Please do not include phone numbers or other personal details.
        </p>
      </div>

      <div className="flex flex-wrap gap-3">
        <Button type="submit" loading={save.isPending}>
          {existing ? "Save changes" : "Post review"}
        </Button>
        <Button type="button" variant="outline" onClick={onDone} disabled={save.isPending}>
          Cancel
        </Button>
      </div>
    </form>
  );
}