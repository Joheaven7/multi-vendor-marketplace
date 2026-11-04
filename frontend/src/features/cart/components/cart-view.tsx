"use client";

import { useState } from "react";
import Link from "next/link";
import { ShoppingBag, Store } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrentUser } from "@/features/auth/hooks";
import { formatPrice } from "@/lib/utils";
import { toast } from "@/store/toast-store";
import { useAcknowledgePrices, useCart, useClearCart } from "../hooks";
import type { CartData } from "../types";
import { CartLineItem } from "./cart-line-item";

function Shell({ children, subtitle }: { children: React.ReactNode; subtitle?: string }) {
  return (
    <PageContainer>
      <h1 className="font-display text-4xl tracking-tight text-ink">Your cart</h1>
      {subtitle && <p className="mt-2 text-sm text-muted">{subtitle}</p>}
      <div className="mt-8">{children}</div>
    </PageContainer>
  );
}

function CartSkeleton() {
  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_22rem]" role="status" aria-label="Loading your cart">
      <div className="space-y-4">
        <Skeleton className="h-48 w-full rounded-lg" />
        <Skeleton className="h-48 w-full rounded-lg" />
      </div>
      <Skeleton className="h-64 w-full rounded-lg" />
    </div>
  );
}

function CheckoutButton({ cart, className }: { cart: CartData; className?: string }) {
  if (!cart.canCheckout) {
    return (
      <Button size="lg" className={className} disabled>
        Proceed to checkout
      </Button>
    );
  }
  return (
    <Link href="/checkout" className={buttonVariants({ size: "lg", className })}>
      Proceed to checkout
    </Link>
  );
}

function CartSummary({ cart }: { cart: CartData }) {
  const sellersCharged = cart.groups.filter((group) => group.deliveryFee > 0).length;

  return (
    <aside
      aria-label="Order summary"
      className="h-fit rounded-lg border border-line bg-surface p-6 shadow-soft lg:sticky lg:top-24"
    >
      <h2 className="font-display text-xl text-ink">Order summary</h2>

      <dl className="mt-5 space-y-3 text-sm">
        <div className="flex justify-between gap-4">
          <dt className="text-muted">Subtotal</dt>
          <dd className="text-ink">{formatPrice(cart.subtotal)}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-muted">Delivery{sellersCharged > 1 ? ` (${sellersCharged} sellers)` : ""}</dt>
          <dd className="text-ink">{formatPrice(cart.deliveryTotal)}</dd>
        </div>
        <div className="flex justify-between gap-4 border-t border-line pt-4 text-base font-medium text-ink">
          <dt>Total</dt>
          <dd>{formatPrice(cart.total)}</dd>
        </div>
      </dl>

      <p className="mt-3 text-xs text-muted">
        Each seller ships separately, so there is one delivery fee per seller.
      </p>

      <div className="hidden lg:block">
        <CheckoutButton cart={cart} className="mt-6 w-full" />
      </div>
      {!cart.canCheckout && (
        <p role="alert" className="mt-3 text-sm text-danger">
          Fix or remove the items marked in red to continue.
        </p>
      )}
      <Link href="/shop" className="mt-4 block text-center text-sm font-medium text-accent hover:text-accent-hover">
        Continue shopping
      </Link>
    </aside>
  );
}

export function CartView() {
  const { data: user, isLoading: userLoading } = useCurrentUser();
  const { data: cart, isLoading: cartLoading, isError, refetch } = useCart();
  const clear = useClearCart();
  const acknowledge = useAcknowledgePrices();
  const [confirmClear, setConfirmClear] = useState(false);

  if (userLoading || (user && user.role !== "ADMIN" && cartLoading)) {
    return (
      <Shell>
        <CartSkeleton />
      </Shell>
    );
  }

  if (!user) {
    return (
      <Shell>
        <EmptyState
          icon={<ShoppingBag />}
          title="Sign in to see your cart"
          description="Your cart is saved to your account, so you can pick up where you left off on any device."
          action={
            <div className="flex flex-col gap-3 sm:flex-row">
              <Link href="/login?next=%2Fcart" className={buttonVariants()}>
                Sign in
              </Link>
              <Link href="/register?next=%2Fcart" className={buttonVariants({ variant: "outline" })}>
                Create an account
              </Link>
            </div>
          }
        />
      </Shell>
    );
  }

  if (user.role === "ADMIN") {
    return (
      <Shell>
        <EmptyState
          icon={<Store />}
          title="Admin accounts cannot shop"
          description="Use a customer or seller account to try the cart and checkout."
        />
      </Shell>
    );
  }

  if (isError || !cart) {
    return (
      <Shell>
        <ErrorState title="Unable to load your cart" onRetry={() => refetch()} />
      </Shell>
    );
  }

  if (cart.itemCount === 0) {
    return (
      <Shell>
        <EmptyState
          icon={<ShoppingBag />}
          title="Your cart is empty"
          description="When you add products, they will appear here."
          action={
            <Link href="/shop" className={buttonVariants()}>
              Start shopping
            </Link>
          }
        />
      </Shell>
    );
  }

  const priceChanged = cart.groups.some((group) =>
    group.lines.some((line) => line.issues.some((issue) => issue.code === "PRICE_CHANGED")),
  );

  const acceptPrices = async () => {
    try {
      await acknowledge.mutateAsync();
    } catch (error) {
      toast.error("Could not update the cart", error instanceof Error ? error.message : undefined);
    }
  };

  const confirmClearCart = async () => {
    try {
      await clear.mutateAsync();
      toast.success("Cart emptied");
    } catch (error) {
      toast.error("Could not empty the cart", error instanceof Error ? error.message : undefined);
    }
    setConfirmClear(false);
  };

  return (
    <Shell subtitle={`${cart.itemCount} ${cart.itemCount === 1 ? "item" : "items"}`}>
      {priceChanged && (
        <Alert variant="info" className="mb-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p>Some prices changed since you added them. The totals below use the new prices.</p>
            <Button size="sm" variant="outline" loading={acknowledge.isPending} onClick={acceptPrices}>
              Accept new prices
            </Button>
          </div>
        </Alert>
      )}

      <div className="grid gap-8 pb-28 lg:grid-cols-[1fr_22rem] lg:pb-0">
        <div className="space-y-6">
          {cart.groups.map((group) => (
            <section
              key={group.seller.id}
              aria-labelledby={`seller-${group.seller.id}`}
              className="overflow-hidden rounded-lg border border-line bg-surface"
            >
              <header className="flex items-center justify-between gap-4 border-b border-line px-5 py-4">
                <h2 id={`seller-${group.seller.id}`} className="text-sm font-medium text-ink">
                  Sold by{" "}
                  {group.seller.slug ? (
                    <Link href={`/store/${group.seller.slug}`} className="hover:text-accent">
                      {group.seller.storeName}
                    </Link>
                  ) : (
                    group.seller.storeName
                  )}
                </h2>
                {group.deliveryFee > 0 && (
                  <p className="text-xs text-muted">Delivery {formatPrice(group.deliveryFee)}</p>
                )}
              </header>

              <ul className="divide-y divide-line">
                {group.lines.map((line) => (
                  <li key={line.variantId}>
                    <CartLineItem line={line} />
                  </li>
                ))}
              </ul>

              <footer className="flex items-center justify-between border-t border-line px-5 py-4 text-sm">
                <span className="text-muted">Subtotal</span>
                <span className="font-medium text-ink">{formatPrice(group.subtotal)}</span>
              </footer>
            </section>
          ))}

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="text-sm text-muted underline-offset-2 hover:text-danger hover:underline"
            >
              Clear cart
            </button>
          </div>
        </div>

        <CartSummary cart={cart} />
      </div>

      {/* Mobile: the total and the checkout button stay within reach. */}
      <div className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-4 border-t border-line bg-surface/95 p-4 backdrop-blur lg:hidden">
        <div>
          <p className="text-xs text-muted">Total</p>
          <p className="text-lg font-medium text-ink">{formatPrice(cart.total)}</p>
        </div>
        <CheckoutButton cart={cart} className="flex-1 sm:flex-none" />
      </div>

      <ConfirmDialog
        open={confirmClear}
        onClose={() => setConfirmClear(false)}
        onConfirm={confirmClearCart}
        loading={clear.isPending}
        variant="danger"
        title="Empty your cart?"
        description="All items will be removed from your cart."
        confirmLabel="Empty cart"
      />
    </Shell>
  );
}