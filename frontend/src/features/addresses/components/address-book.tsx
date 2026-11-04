"use client";

import { useState } from "react";
import { MapPin, Pencil, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrentUser } from "@/features/auth/hooks";
import { toast } from "@/store/toast-store";
import { useAddresses, useDeleteAddress, useSetDefaultAddress } from "../hooks";
import { formatAddress } from "../format";
import type { Address } from "../types";
import { AddressFormModal } from "./address-form-modal";

type FormState = { address?: Address } | null;

export function AddressBook() {
  const { data: user } = useCurrentUser();
  const { data: addresses, isLoading, isError, refetch } = useAddresses();
  const setDefault = useSetDefaultAddress();
  const remove = useDeleteAddress();
  const [form, setForm] = useState<FormState>(null);
  const [deleting, setDeleting] = useState<Address | null>(null);

  if (user?.role === "ADMIN") {
    return (
      <EmptyState
        icon={<MapPin />}
        title="Admin accounts have no address book"
        description="Delivery addresses belong to customer and seller accounts."
      />
    );
  }

  if (isError) return <ErrorState title="Unable to load your addresses" onRetry={() => refetch()} />;

  const addButton = (
    <Button leftIcon={<Plus className="size-4" />} onClick={() => setForm({})}>
      Add an address
    </Button>
  );

  const makeDefault = async (address: Address) => {
    try {
      await setDefault.mutateAsync(address.id);
      toast.success("Default address changed");
    } catch (error) {
      toast.error("Could not change the default", error instanceof Error ? error.message : undefined);
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    try {
      await remove.mutateAsync(deleting.id);
      toast.success("Address deleted");
    } catch (error) {
      toast.error("Could not delete the address", error instanceof Error ? error.message : undefined);
    }
    setDeleting(null);
  };

  return (
    <div className="space-y-6">
      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2" role="status" aria-label="Loading your addresses">
          <Skeleton className="h-44 w-full rounded-lg" />
          <Skeleton className="h-44 w-full rounded-lg" />
        </div>
      ) : !addresses || addresses.length === 0 ? (
        <EmptyState
          icon={<MapPin />}
          title="No saved addresses"
          description="Save an address to check out faster."
          action={addButton}
        />
      ) : (
        <>
          <div className="flex justify-end">{addButton}</div>
          <ul className="grid gap-4 sm:grid-cols-2">
            {addresses.map((address) => (
              <li key={address.id} className="flex flex-col rounded-lg border border-line bg-surface p-5 shadow-soft">
                <div className="flex items-start justify-between gap-3">
                  <p className="font-medium text-ink">{address.label || address.fullName}</p>
                  {address.isDefault && <Badge variant="accent">Default</Badge>}
                </div>
                <div className="mt-2 flex-1 space-y-0.5 text-sm text-muted">
                  {address.label && <p className="text-ink">{address.fullName}</p>}
                  <p>{formatAddress(address)}</p>
                  <p>{address.phone}</p>
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4">
                  <Button
                    size="sm"
                    variant="outline"
                    leftIcon={<Pencil className="size-4" />}
                    onClick={() => setForm({ address })}
                    aria-label={`Edit address ${address.label || address.fullName}`}
                  >
                    Edit
                  </Button>
                  {!address.isDefault && (
                    <Button
                      size="sm"
                      variant="ghost"
                      loading={setDefault.isPending && setDefault.variables === address.id}
                      onClick={() => makeDefault(address)}
                    >
                      Make default
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    className="ml-auto text-muted hover:text-danger"
                    leftIcon={<Trash2 className="size-4" />}
                    onClick={() => setDeleting(address)}
                    aria-label={`Delete address ${address.label || address.fullName}`}
                  >
                    Delete
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      {form && <AddressFormModal address={form.address} onClose={() => setForm(null)} />}

      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        onConfirm={confirmDelete}
        loading={remove.isPending}
        variant="danger"
        title="Delete this address?"
        description="You can add it again later."
        confirmLabel="Delete"
      />
    </div>
  );
}