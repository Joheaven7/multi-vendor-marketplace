"use client";

import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/error-state";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { applyServerErrors } from "@/lib/forms";
import { formatPrice } from "@/lib/utils";
import { toast } from "@/store/toast-store";
import { useAdminSettings, useUpdateAdminSettings } from "../hooks";
import { settingsSchema, type SettingsValues } from "../schema";

const EXAMPLE_AMOUNT = 10_000;

export function SettingsForm() {
  const { data, isLoading, isError, refetch } = useAdminSettings();
  const update = useUpdateAdminSettings();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    control,
    setError,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<SettingsValues>({
    resolver: zodResolver(settingsSchema),
    // Fills the form when the settings arrive, and again after they are saved.
    values: data,
  });
  const commissionRatePercent = useWatch({ control, name: "commissionRatePercent" });

  if (isError) return <ErrorState title="Unable to load the settings" onRetry={() => refetch()} />;
  if (isLoading || !data) {
    return (
      <div className="max-w-xl space-y-4" role="status" aria-label="Loading the settings">
        <Skeleton className="h-20 w-full rounded-lg" />
        <Skeleton className="h-20 w-full rounded-lg" />
      </div>
    );
  }

  const rate = Number(commissionRatePercent);
  const validRate = Number.isFinite(rate) && rate >= 0 && rate <= 50;
  // An illustration only: the server does the real calculation (rounded to whole ETB).
  const commission = validRate ? Math.round((EXAMPLE_AMOUNT * Math.round(rate * 100)) / 10_000) : null;

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await update.mutateAsync(values);
      toast.success("Settings saved", "New orders will use these values.");
    } catch (error) {
      setFormError(applyServerErrors(error, setError));
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate className="max-w-xl space-y-6">
      <Alert variant="info">
        Changes apply to <strong>new orders only</strong>. Orders that were already placed keep the delivery fee and
        commission rate they were created with.
      </Alert>
      {formError && <Alert variant="error">{formError}</Alert>}

      <div className="space-y-6 rounded-lg border border-line bg-surface p-6 shadow-soft">
        <Input
          label="Delivery fee (ETB)"
          type="number"
          inputMode="numeric"
          min={0}
          step={1}
          hint="Charged once for each seller in an order. It goes to the seller, who ships."
          error={errors.deliveryFee?.message}
          {...register("deliveryFee", { valueAsNumber: true })}
        />

        <div>
          <Input
            label="Commission rate (%)"
            type="number"
            inputMode="decimal"
            min={0}
            max={50}
            step={0.5}
            hint="Taken from the items of each seller order (not from the delivery fee). At most 50%."
            error={errors.commissionRatePercent?.message}
            {...register("commissionRatePercent", { valueAsNumber: true })}
          />
          {commission !== null && (
            <p className="mt-3 rounded-md bg-canvas px-3 py-2 text-sm text-muted">
              Example: on {formatPrice(EXAMPLE_AMOUNT)} of items, the marketplace keeps{" "}
              <strong className="text-ink">{formatPrice(commission)}</strong> and the seller receives{" "}
              <strong className="text-ink">{formatPrice(EXAMPLE_AMOUNT - commission)}</strong>, plus the delivery fee.
            </p>
          )}
        </div>
      </div>

      <Button type="submit" size="lg" loading={isSubmitting} disabled={!isDirty}>
        Save changes
      </Button>
    </form>
  );
}