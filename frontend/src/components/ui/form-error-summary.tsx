"use client";

import { useEffect, useRef } from "react";
import { Alert } from "./alert";

type FieldErrorLike = { message?: string } | Record<string, unknown> | undefined;

function collectMessages(errors: Record<string, FieldErrorLike> | undefined, out: string[] = []): string[] {
  if (!errors) return out;
  for (const value of Object.values(errors)) {
    if (!value || typeof value !== "object") continue;
    if ("message" in value && typeof value.message === "string" && value.message) {
      out.push(value.message);
    } else {
      collectMessages(value as Record<string, FieldErrorLike>, out);
    }
  }
  return out;
}

type FormErrorSummaryProps = {
  /** Server or form-level error message. */
  error?: string | null;
  /** react-hook-form `formState.errors` object. */
  errors?: Record<string, FieldErrorLike>;
  /** Pass `formState.submitCount` (or a counter incremented on failed submit) so focus moves on retry. */
  submitCount?: number;
  className?: string;
};

/**
 * Focusable form error summary (WCAG 3.3.1): receives focus after a failed submit so keyboard
 * and screen-reader users hear what needs fixing right away.
 */
export function FormErrorSummary({ error, errors, submitCount = 0, className }: FormErrorSummaryProps) {
  const ref = useRef<HTMLDivElement>(null);
  const fieldMessages = collectMessages(errors);
  const hasContent = Boolean(error) || (submitCount > 0 && fieldMessages.length > 0);
  const signature = `${error ?? ""}|${submitCount}|${fieldMessages.join("|")}`;

  useEffect(() => {
    if (hasContent) {
      ref.current?.focus();
    }
  }, [hasContent, signature]);

  if (!hasContent) return null;

  return (
    <div ref={ref} tabIndex={-1} className="outline-none focus-visible:outline-none">
      <Alert variant="error" className={className}>
        {error ? (
          <p>{error}</p>
        ) : (
          <div>
            <p className="font-medium">Please fix the following before continuing:</p>
            <ul className="mt-1.5 list-disc space-y-1 pl-5">
              {fieldMessages.map((message, index) => (
                <li key={`${index}-${message}`}>{message}</li>
              ))}
            </ul>
          </div>
        )}
      </Alert>
    </div>
  );
}
