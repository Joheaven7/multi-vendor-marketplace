"use client";

import { useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/error-state";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { applyServerErrors } from "@/lib/forms";
import { toast } from "@/store/toast-store";
import { useStoreProfile, useUpdateStore } from "../hooks";

const storeSchema = z.object({
  storeName: z.string().trim().min(3, "Use at least 3 characters").max(60, "Use at most 60 characters"),
  description: z.string().trim().max(500, "Use at most 500 characters"),
});
type StoreValues = z.infer<typeof storeSchema>;

export function StoreForm() {
  const { data, isLoading, isError, refetch } = useStoreProfile();
  const update = useUpdateStore();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<StoreValues>({
    resolver: zodResolver(storeSchema),
    values: data ? { storeName: data.storeName, description: data.description } : undefined,
  });

  if (isError) return <ErrorState title="Unable to load your store" onRetry={() => refetch()} />;
  if (isLoading || !data) return <Skeleton className="h-96 w-full max-w-xl rounded-lg" />;

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await update.mutateAsync(values);
      toast.success("Store saved");
    } catch (error) {
      setFormError(applyServerErrors(error, setError));
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate className="max-w-xl space-y-6">
      <Alert variant="info">
        Your store link stays the same when you change the name: <strong>/store/{data.slug}</strong>
      </Alert>
      {formError && <Alert variant="error">{formError}</Alert>}

      <div className="space-y-6 rounded-lg border border-line bg-surface p-6 shadow-soft">
        <Input label="Store name" error={errors.storeName?.message} {...register("storeName")} />
        <div>
          <label htmlFor="store-description" className="text-sm font-medium text-ink">
            Description (optional)
          </label>
          <textarea
            id="store-description"
            rows={5}
            className="mt-2 w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-base text-ink placeholder:text-subtle focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/30"
            placeholder="What you sell, and what makes your store different"
            {...register("description")}
          />
          {errors.description && <p className="mt-1 text-sm text-danger">{errors.description.message}</p>}
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <Button type="submit" size="lg" loading={isSubmitting} disabled={!isDirty}>
          Save changes
        </Button>
        <Link href={`/store/${data.slug}`} className="inline-flex items-center text-sm font-medium text-accent hover:text-accent-hover">
          View your public store
        </Link>
      </div>
    </form>
  );
}