"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { applyServerErrors } from "@/lib/forms";
import { ETHIOPIAN_REGIONS } from "@/lib/regions";
import { toast } from "@/store/toast-store";
import { useCreateAddress, useUpdateAddress } from "../hooks";
import { addressSchema, type AddressValues } from "../schema";
import type { Address, AddressInput } from "../types";

type AddressFormModalProps = {
  /** Present when editing. */
  address?: Address;
  onClose: () => void;
  /** Called with the saved address, for example to select it in checkout. */
  onSaved?: (address: Address) => void;
};

export function AddressFormModal({ address, onClose, onSaved }: AddressFormModalProps) {
  const create = useCreateAddress();
  const update = useUpdateAddress();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting, submitCount },
  } = useForm<AddressValues>({
    resolver: zodResolver(addressSchema),
    defaultValues: {
      label: address?.label ?? "",
      fullName: address?.fullName ?? "",
      phone: address?.phone ?? "",
      region: address?.region ?? "",
      city: address?.city ?? "",
      subcity: address?.subcity ?? "",
      details: address?.details ?? "",
      isDefault: address?.isDefault ?? false,
    },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);

    const input: AddressInput = {
      label: values.label || undefined,
      fullName: values.fullName,
      phone: values.phone,
      region: values.region,
      city: values.city,
      subcity: values.subcity || undefined,
      details: values.details || undefined,
      isDefault: values.isDefault,
    };

    try {
      const saved = address
        ? await update.mutateAsync({ id: address.id, input })
        : await create.mutateAsync(input);
      toast.success(address ? "Address updated" : "Address saved");
      onSaved?.(saved);
      onClose();
    } catch (error) {
      setFormError(applyServerErrors(error, setError));
    }
  });

  return (
    <Modal
      open
      onClose={onClose}
      title={address ? "Edit address" : "New address"}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" form="address-form" loading={isSubmitting}>
            {address ? "Save changes" : "Save address"}
          </Button>
        </>
      }
    >
      <form id="address-form" onSubmit={onSubmit} noValidate className="space-y-5">
        <FormErrorSummary error={formError} errors={errors} submitCount={submitCount} />

        <Input
          label="Label (optional)"
          placeholder="Home, Work…"
          error={errors.label?.message}
          {...register("label")}
        />
        <div className="grid gap-5 sm:grid-cols-2">
          <Input
            label="Recipient's full name"
            autoComplete="name"
            required
            error={errors.fullName?.message}
            {...register("fullName")}
          />
          <Input
            label="Phone"
            type="tel"
            autoComplete="tel"
            placeholder="0911223344"
            required
            error={errors.phone?.message}
            {...register("phone")}
          />
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <Select label="Region" required error={errors.region?.message} {...register("region")}>
            <option value="">Choose a region</option>
            {ETHIOPIAN_REGIONS.map((region) => (
              <option key={region} value={region}>
                {region}
              </option>
            ))}
          </Select>
          <Input label="City" autoComplete="address-level2" required error={errors.city?.message} {...register("city")} />
        </div>
        <Input
          label="Subcity / woreda (optional)"
          error={errors.subcity?.message}
          {...register("subcity")}
        />
        <Input
          label="Street or landmark (optional)"
          hint="Anything that helps the courier find you."
          error={errors.details?.message}
          {...register("details")}
        />
        <Checkbox
          label="Use as my default address"
          disabled={address?.isDefault}
          description={address?.isDefault ? "This is already your default address." : undefined}
          {...register("isDefault")}
        />
      </form>
    </Modal>
  );
}