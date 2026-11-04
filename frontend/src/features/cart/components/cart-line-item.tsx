"use client";

import Image from "next/image";
import Link from "next/link";
import { ImageIcon, Info, Trash2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Price } from "@/components/ui/price";
import { QuantitySelector } from "@/components/ui/quantity-selector";
import { cn, formatPrice } from "@/lib/utils";
import { toast } from "@/store/toast-store";
import { useRemoveCartItem, useUpdateCartItem } from "../hooks";
import type { CartLine } from "../types";

export function CartLineItem({ line }: { line: CartLine }) {
  const update = useUpdateCartItem();
  const remove = useRemoveCartItem();

  // Only this line's controls are disabled while it is being changed.
  const busy =
    (update.isPending && update.variables?.variantId === line.variantId) ||
    (remove.isPending && remove.variables === line.variantId);

  const problems = line.issues.filter((issue) => issue.code !== "PRICE_CHANGED");
  const priceChange = line.issues.find((issue) => issue.code === "PRICE_CHANGED");
  const shortStock = line.issues.find((issue) => issue.code === "INSUFFICIENT_STOCK");
  const linkable = Boolean(line.productSlug) && line.purchasable;

  const changeQuantity = async (quantity: number) => {
    try {
      await update.mutateAsync({ variantId: line.variantId, quantity });
    } catch (error) {
      toast.error("Could not change the quantity", error instanceof Error ? error.message : undefined);
    }
  };

  const removeLine = async () => {
    try {
      await remove.mutateAsync(line.variantId);
      toast.success("Removed from cart", line.productName);
    } catch (error) {
      toast.error("Could not remove the item", error instanceof Error ? error.message : undefined);
    }
  };

  const image = (
    <span className="relative block size-24 shrink-0 overflow-hidden rounded-md border border-line bg-canvas sm:size-28">
      {line.image ? (
        <Image
          src={line.image}
          alt={linkable ? line.productName : ""}
          fill
          sizes="112px"
          className={cn("object-cover", !line.purchasable && "opacity-50")}
        />
      ) : (
        <span className="flex size-full items-center justify-center text-subtle" aria-hidden>
          <ImageIcon className="size-6" />
        </span>
      )}
    </span>
  );

  return (
    <div className={cn("flex gap-4 p-5", !line.purchasable && "bg-danger-soft/30")}>
      {linkable ? <Link href={`/product/${line.productSlug}`}>{image}</Link> : image}

      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            {linkable ? (
              <Link href={`/product/${line.productSlug}`} className="font-medium text-ink hover:text-accent">
                {line.productName}
              </Link>
            ) : (
              <p className="font-medium text-ink">{line.productName}</p>
            )}
            {line.optionSummary && <p className="mt-0.5 text-sm text-muted">{line.optionSummary}</p>}
          </div>
          {line.purchasable && (
            <p className="shrink-0 text-sm font-medium text-ink">{formatPrice(line.lineTotal)}</p>
          )}
        </div>

        {line.unitFinalPrice > 0 && (
          <div className="mt-1">
            <Price
              size="sm"
              price={line.unitPrice}
              finalPrice={line.unitFinalPrice}
              discountPercent={line.discountPercent}
            />
          </div>
        )}

        {(problems.length > 0 || priceChange) && (
          <ul className="mt-3 space-y-1.5">
            {problems.map((issue) => (
              <li key={issue.code} role="alert" className="flex items-start gap-2 text-sm text-danger">
                <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span>
                  {issue.message}
                  {shortStock && issue.code === "INSUFFICIENT_STOCK" && (issue.availableQuantity ?? 0) > 0 && (
                    <>
                      {" "}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => changeQuantity(issue.availableQuantity as number)}
                        className="font-medium underline underline-offset-2 hover:no-underline disabled:opacity-50"
                      >
                        Set to {issue.availableQuantity}
                      </button>
                    </>
                  )}
                </span>
              </li>
            ))}
            {priceChange && (
              <li className="flex items-start gap-2 text-sm text-info">
                <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span>
                  The price changed from {formatPrice(priceChange.previousPrice ?? 0)} to{" "}
                  {formatPrice(line.unitFinalPrice)}.
                </span>
              </li>
            )}
          </ul>
        )}

        <div className="mt-4 flex items-center justify-between gap-3">
          {line.maxQuantity > 0 ? (
            <QuantitySelector
              value={line.quantity}
              max={line.maxQuantity}
              disabled={busy}
              onChange={changeQuantity}
            />
          ) : (
            <span />
          )}
          <Button
            variant="ghost"
            size="sm"
            className="text-muted hover:text-danger"
            leftIcon={<Trash2 className="size-4" />}
            disabled={busy}
            onClick={removeLine}
            aria-label={`Remove ${line.productName} from cart`}
          >
            Remove
          </Button>
        </div>
      </div>
    </div>
  );
}