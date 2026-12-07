"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/error-state";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { applyServerErrors } from "@/lib/forms";
import { ETHIOPIAN_REGIONS } from "@/lib/regions";
import { toast } from "@/store/toast-store";
import { useSellerSettings, useUpdateSellerSettings } from "../hooks";

const settingsSchema = z.object({
  businessName: z.string().trim().min(2, "Use at least 2 characters").max(100, "Use at most 100 characters"),
  phone: z.string().trim().min(9, "Enter a valid phone number"),
  tinNumber: z.string().trim().regex(/^(\d{10})?$/, "TIN must be 10 digits, or left empty"),
  region: z.string().min(1, "Choose a region"),
  city: z.string().trim().min(2, "Enter the city").max(60, "Use at most 60 characters"),
  subcity: z.string().trim().max(60, "Use at most 60 characters"),
  details: z.string().trim().max(200, "Use at most 200 characters"),
});
type SettingsValues = z.infer<typeof settingsSchema>;

export function SellerSettingsForm() {
  const { data, isLoading, isError, refetch } = useSellerSettings();
  const update = useUpdateSellerSettings();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<SettingsValues>({
    resolver: zodResolver(settingsSchema),
    values: data
      ? {
          businessName: data.businessName,
          phone: data.phone,
          tinNumber: data.tinNumber,
          region: data.address.region,
          city: data.address.city,
          subcity: data.address.subcity,
          details: data.address.details,
        }
      : undefined,
  });

  if (isError) return <ErrorState title="Unable to load your settings" onRetry={() => refetch()} />;
  if (isLoading || !data) return <Skeleton className="h-96 w-full max-w-xl rounded-lg" />;

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await update.mutateAsync({
        businessName: values.businessName,
        phone: values.phone,
        tinNumber: values.tinNumber,
        address: {
          region: values.region,
          city: values.city,
          subcity: values.subcity,
          details: values.details,
        },
      });
      toast.success("Settings saved");
    } catch (error) {
      setFormError(applyServerErrors(error, setError));
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate className="max-w-xl space-y-6">
      <Alert variant="info">These details are private. Customers never see them.</Alert>
      {formError && <Alert variant="error">{formError}</Alert>}

      <div className="space-y-6 rounded-lg border border-line bg-surface p-6 shadow-soft">
        <Input label="Business name" error={errors.businessName?.message} {...register("businessName")} />
        <div className="grid gap-5 sm:grid-cols-2">
          <Input label="Phone" type="tel" error={errors.phone?.message} {...register("phone")} />
          <Input
            label="TIN (optional)"
            inputMode="numeric"
            hint="10 digits"
            error={errors.tinNumber?.message}
            {...register("tinNumber")}
          />
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <Select label="Region" error={errors.region?.message} {...register("region")}>
            <option value="">Choose a region</option>
            {ETHIOPIAN_REGIONS.map((region) => (
              <option key={region} value={region}>
                {region}
              </option>
            ))}
          </Select>
          <Input label="City" error={errors.city?.message} {...register("city")} />
        </div>
        <Input label="Subcity (optional)" error={errors.subcity?.message} {...register("subcity")} />
        <Input label="Street or landmark (optional)" error={errors.details?.message} {...register("details")} />
      </div>

      <Button type="submit" size="lg" loading={isSubmitting} disabled={!isDirty}>
        Save changes
      </Button>
    </form>
  );
}