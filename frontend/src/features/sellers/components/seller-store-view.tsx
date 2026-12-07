"use client";

import Link from "next/link";
import { ExternalLink, MapPin, Phone, Store } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate } from "@/lib/format";
import { useMySeller } from "../hooks";
import type { SellerStatus } from "../types";

const STATUS_BADGE: Record<SellerStatus, { label: string; variant: BadgeVariant }> = {
  ACTIVE: { label: "Active store", variant: "success" },
  PENDING: { label: "Pending approval", variant: "warning" },
  REJECTED: { label: "Rejected", variant: "danger" },
  SUSPENDED: { label: "Suspended", variant: "danger" },
};

export function SellerStoreView() {
  const { data: seller, isLoading, isError, refetch } = useMySeller();

  if (isError) return <ErrorState title="Unable to load your store profile" onRetry={() => refetch()} />;
  if (isLoading) {
    return (
      <div className="space-y-6" role="status" aria-label="Loading store details">
        <Skeleton className="h-36 w-full rounded-lg" />
        <Skeleton className="h-44 w-full rounded-lg" />
      </div>
    );
  }

  if (!seller) {
    return (
      <EmptyState
        icon={<Store />}
        title="No store found"
        description="Complete a seller application to set up your storefront."
        action={
          <Link href="/become-seller" className={buttonVariants()}>
            Apply to sell
          </Link>
        }
      />
    );
  }

  const badge = STATUS_BADGE[seller.status];
  const location = [seller.address.details, seller.address.subcity, seller.address.city, seller.address.region]
    .filter(Boolean)
    .join(", ");

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-5 rounded-lg border border-line bg-surface p-6 shadow-soft sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-4">
          <Avatar name={seller.storeName} src={seller.logo?.url} size="lg" />
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="font-display text-2xl text-ink">{seller.storeName}</h2>
              <Badge variant={badge.variant} dot>
                {badge.label}
              </Badge>
            </div>
            <p className="mt-1 text-sm text-muted">@{seller.slug}</p>
            {seller.description && <p className="mt-2 max-w-2xl text-sm text-ink">{seller.description}</p>}
          </div>
        </div>

        <div className="flex flex-wrap gap-3">
          {seller.status === "ACTIVE" && (
            <Link href={`/store/${seller.slug}`} className={buttonVariants({ variant: "outline" })}>
              View storefront
              <ExternalLink className="ml-2 size-4" aria-hidden />
            </Link>
          )}
          <Link href="/seller/products" className={buttonVariants()}>
            Manage products
          </Link>
        </div>
      </div>

      <dl className="grid gap-5 rounded-lg border border-line bg-surface p-6 text-sm shadow-soft sm:grid-cols-2">
        <div>
          <dt className="text-xs font-medium uppercase tracking-wider text-muted">Business name</dt>
          <dd className="mt-1.5 text-ink">{seller.businessName}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium uppercase tracking-wider text-muted">Phone</dt>
          <dd className="mt-1.5 flex items-center gap-1.5 text-ink">
            <Phone className="size-4 text-muted" aria-hidden />
            {seller.phone}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-medium uppercase tracking-wider text-muted">Location</dt>
          <dd className="mt-1.5 flex items-center gap-1.5 text-ink">
            <MapPin className="size-4 shrink-0 text-muted" aria-hidden />
            <span>{location}</span>
          </dd>
        </div>
        <div>
          <dt className="text-xs font-medium uppercase tracking-wider text-muted">TIN number</dt>
          <dd className="mt-1.5 text-ink">{seller.tinNumber || "Not provided"}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium uppercase tracking-wider text-muted">Application submitted</dt>
          <dd className="mt-1.5 text-ink">{formatDate(seller.submittedAt)}</dd>
        </div>
        {seller.reviewedAt && (
          <div>
            <dt className="text-xs font-medium uppercase tracking-wider text-muted">Reviewed</dt>
            <dd className="mt-1.5 text-ink">{formatDate(seller.reviewedAt)}</dd>
          </div>
        )}
      </dl>
    </div>
  );
}
