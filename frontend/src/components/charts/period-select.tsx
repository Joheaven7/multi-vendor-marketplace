"use client";

import { cn } from "@/lib/utils";

const OPTIONS = [7, 30, 90] as const;
export type Period = (typeof OPTIONS)[number];

type PeriodSelectProps = {
  value: Period;
  onChange: (days: Period) => void;
  label?: string;
};

/** A small switch between the last 7, 30 or 90 days. */
export function PeriodSelect({ value, onChange, label = "Period" }: PeriodSelectProps) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-md border border-line-strong bg-surface p-0.5">
      {OPTIONS.map((days) => (
        <button
          key={days}
          type="button"
          role="radio"
          aria-checked={value === days}
          onClick={() => onChange(days)}
          className={cn(
            "rounded px-3 py-1.5 text-sm transition-colors",
            value === days ? "bg-ink text-white" : "text-ink hover:bg-canvas",
          )}
        >
          {days} days
        </button>
      ))}
    </div>
  );
}