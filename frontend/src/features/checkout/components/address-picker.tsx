"use client";

import Link from "next/link";
import { Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatAddress } from "@/features/addresses/format";
import type { Address } from "@/features/addresses/types";
import { cn } from "@/lib/utils";

type AddressPickerProps = {
  addresses: Address[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onAdd: () => void;
};

export function AddressPicker({ addresses, selectedId, onSelect, onAdd }: AddressPickerProps) {
  return (
    <div>
      {addresses.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line-strong px-4 py-6 text-center text-sm text-muted">
          You have no saved addresses yet. Add one to continue.
        </p>
      ) : (
        <div role="radiogroup" aria-label="Delivery address" className="grid gap-3 sm:grid-cols-2">
          {addresses.map((address) => {
            const selected = address.id === selectedId;
            return (
              <button
                key={address.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => onSelect(address.id)}
                className={cn(
                  "rounded-lg border p-4 text-left transition-colors",
                  selected ? "border-accent bg-accent-soft/50" : "border-line-strong bg-surface hover:border-accent",
                )}
              >
                <span className="flex items-start justify-between gap-2">
                  <span className="font-medium text-ink">{address.label || address.fullName}</span>
                  {address.isDefault && <Badge variant="accent">Default</Badge>}
                </span>
                {address.label && <span className="mt-1 block text-sm text-ink">{address.fullName}</span>}
                <span className="mt-1 block text-sm text-muted">{formatAddress(address)}</span>
                <span className="mt-1 block text-sm text-muted">{address.phone}</span>
              </button>
            );
          })}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-4">
        <Button variant="outline" size="sm" leftIcon={<Plus className="size-4" />} onClick={onAdd}>
          Add a new address
        </Button>
        {addresses.length > 0 && (
          <Link href="/dashboard/addresses" className="text-sm text-muted underline-offset-2 hover:text-ink hover:underline">
            Manage addresses
          </Link>
        )}
      </div>
    </div>
  );
}