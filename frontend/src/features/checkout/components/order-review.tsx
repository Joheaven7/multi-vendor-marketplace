import Image from "next/image";
import Link from "next/link";
import { ImageIcon } from "lucide-react";
import type { CartData } from "@/features/cart/types";
import { formatPrice } from "@/lib/utils";

export function OrderReview({ cart }: { cart: CartData }) {
  return (
    <div className="space-y-6">
      {cart.groups.map((group) => (
        <section key={group.seller.id} aria-label={`Items from ${group.seller.storeName}`}>
          <div className="flex items-center justify-between gap-4 border-b border-line pb-2 text-sm">
            <p className="font-medium text-ink">
              Sold by{" "}
              {group.seller.slug ? (
                <Link href={`/store/${group.seller.slug}`} className="hover:text-accent">
                  {group.seller.storeName}
                </Link>
              ) : (
                group.seller.storeName
              )}
            </p>
            <p className="text-muted">Delivery {formatPrice(group.deliveryFee)}</p>
          </div>

          <ul className="divide-y divide-line">
            {group.lines.map((line) => (
              <li key={line.variantId} className="flex gap-4 py-4">
                <span className="relative block size-16 shrink-0 overflow-hidden rounded-md border border-line bg-canvas">
                  {line.image ? (
                    <Image src={line.image} alt="" fill sizes="64px" className="object-cover" />
                  ) : (
                    <span className="flex size-full items-center justify-center text-subtle" aria-hidden>
                      <ImageIcon className="size-5" />
                    </span>
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-ink">{line.productName}</p>
                  {line.optionSummary && <p className="text-sm text-muted">{line.optionSummary}</p>}
                  <p className="text-sm text-muted">
                    {line.quantity} × {formatPrice(line.unitFinalPrice)}
                  </p>
                  {!line.purchasable && (
                    <p role="alert" className="mt-1 text-sm text-danger">
                      {line.issues[0]?.message}
                    </p>
                  )}
                </div>
                {line.purchasable && (
                  <p className="shrink-0 text-sm font-medium text-ink">{formatPrice(line.lineTotal)}</p>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}