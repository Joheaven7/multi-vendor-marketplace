"use client";

import { useRef } from "react";
import type { KeyboardEvent } from "react";
import { Star } from "lucide-react";
import { cn } from "@/lib/utils";

type StarInputProps = {
  /** 0 means nothing chosen yet. */
  value: number;
  onChange: (rating: number) => void;
  label?: string;
  disabled?: boolean;
};

/** Five stars as a radio group: works with the mouse, with touch, and with the arrow keys. */
export function StarInput({ value, onChange, label = "Your rating", disabled }: StarInputProps) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  const choose = (rating: number) => {
    const next = Math.max(1, Math.min(5, rating));
    onChange(next);
    buttons.current[next - 1]?.focus();
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === "ArrowRight" || event.key === "ArrowUp") {
      event.preventDefault();
      choose((value || 0) + 1);
    } else if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
      event.preventDefault();
      choose((value || 2) - 1);
    }
  };

  return (
    <div role="radiogroup" aria-label={label} className="inline-flex gap-1" onKeyDown={handleKeyDown}>
      {[1, 2, 3, 4, 5].map((rating) => (
        <button
          key={rating}
          ref={(element) => {
            buttons.current[rating - 1] = element;
          }}
          type="button"
          role="radio"
          aria-checked={value === rating}
          aria-label={`${rating} ${rating === 1 ? "star" : "stars"}`}
          tabIndex={value === rating || (value === 0 && rating === 1) ? 0 : -1}
          disabled={disabled}
          onClick={() => onChange(rating)}
          className="rounded p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/30 disabled:opacity-50"
        >
          <Star className={cn("size-8 transition-colors", rating <= value ? "fill-accent text-accent" : "text-line-strong")} />
        </button>
      ))}
    </div>
  );
}