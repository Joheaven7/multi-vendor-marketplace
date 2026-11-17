"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { ShoppingBag, Store } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { AddressFormModal } from "@/features/addresses/components/address-form-modal";
import { useCurrentUser } from "@/features/auth/hooks";
import { cartKeys } from "@/features/cart/hooks";
import { ApiError } from "@/lib/api-client";
import { formatPrice } from "@/lib/utils";
import { toast } from "@/store/toast-store";
import { useQuote, usePay } from "../hooks";
import type { OrderSummary, Payment, PaymentMethod, Quote, Simulation } from "../types";
import { AddressPicker } from "./address-picker";
import { OrderReview } from "./order-review";
import { PaymentOptions } from "./payment-options";
import { PaymentResult } from "./payment-result";

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <PageContainer>
      <h1 className="font-display text-4xl tracking-tight text-ink">Checkout</h1>
      <div className="mt-8">{children}</div>
    </PageContainer>
  );
}

function Section({ step, title, children }: { step: number; title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-line bg-surface p-6 shadow-soft" aria-labelledby={`step-${step}`}>
      <h2 id={`step-${step}`} className="flex items-center gap-3 font-display text-xl text-ink">
        <span className="flex size-7 items-center justify-center rounded-full bg-ink text-sm text-white" aria-hidden>
          {step}
        </span>
        {title}
      </h2>
      <div className="mt-5">{children}</div>
    </section>
  );
}

function CheckoutSkeleton() {
  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_22rem]" role="status" aria-label="Loading checkout">
      <div className="space-y-6">
        <Skeleton className="h-52 w-full rounded-lg" />
        <Skeleton className="h-40 w-full rounded-lg" />
        <Skeleton className="h-64 w-full rounded-lg" />
      </div>
      <Skeleton className="h-64 w-full rounded-lg" />
    </div>
  );
}

type SummaryProps = {
  quote: Quote;
  method: PaymentMethod;
  canPay: boolean;
  paying: boolean;
  onPay: () => void;
  blockedReason: string | null;
  className?: string;
};

function PayButton({ quote, method, canPay, paying, onPay, className }: Omit<SummaryProps, "blockedReason">) {
  return (
    <Button size="lg" className={className} disabled={!canPay} loading={paying} onClick={onPay}>
      {method === "CASH_ON_DELIVERY" ? "Place order (pay on delivery)" : `Pay ${formatPrice(quote.total)}`}
    </Button>
  );
}

function Summary(props: SummaryProps) {
  const { quote, blockedReason } = props;
  const sellersCharged = quote.cart.groups.filter((group) => group.deliveryFee > 0).length;

  return (
    <aside
      aria-label="Order summary"
      className="h-fit rounded-lg border border-line bg-surface p-6 shadow-soft lg:sticky lg:top-24"
    >
      <h2 className="font-display text-xl text-ink">Order summary</h2>
      <dl className="mt-5 space-y-3 text-sm">
        <div className="flex justify-between gap-4">
          <dt className="text-muted">Subtotal</dt>
          <dd className="text-ink">{formatPrice(quote.cart.subtotal)}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-muted">Delivery{sellersCharged > 1 ? ` (${sellersCharged} sellers)` : ""}</dt>
          <dd className="text-ink">{formatPrice(quote.cart.deliveryTotal)}</dd>
        </div>
        <div className="flex justify-between gap-4 border-t border-line pt-4 text-base font-medium text-ink">
          <dt>Total</dt>
          <dd>{formatPrice(quote.total)}</dd>
        </div>
      </dl>

      <div className="hidden lg:block">
        <PayButton {...props} className="mt-6 w-full" />
      </div>
      {blockedReason && (
        <p role="alert" className="mt-3 text-sm text-danger">
          {blockedReason}
        </p>
      )}
      <Link href="/cart" className="mt-4 block text-center text-sm font-medium text-accent hover:text-accent-hover">
        Edit cart
      </Link>
    </aside>
  );
}

type Outcome = { payment: Payment; order: OrderSummary | null };

export function CheckoutView() {
  const queryClient = useQueryClient();
  const { data: user, isLoading: userLoading } = useCurrentUser();
  const { data: quote, isLoading: quoteLoading, isError, refetch } = useQuote();
  const pay = usePay();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [method, setMethod] = useState<PaymentMethod>("MOCK_CARD");
  const [simulate, setSimulate] = useState<Simulation>("success");
  const [addingAddress, setAddingAddress] = useState(false);
  const [result, setResult] = useState<Outcome | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // One key per payment attempt. A retry after a network error reuses it (so it can never pay twice);
  // changing the address, method or total starts a new attempt.
  const attempt = useRef<{ fingerprint: string; key: string } | null>(null);

  if (userLoading || (user && user.role !== "ADMIN" && quoteLoading)) {
    return (
      <Shell>
        <CheckoutSkeleton />
      </Shell>
    );
  }

  if (!user) {
    return (
      <Shell>
        <EmptyState
          icon={<ShoppingBag />}
          title="Sign in to check out"
          description="Your cart is saved to your account."
          action={
            <Link href="/login?next=%2Fcheckout" className={buttonVariants()}>
              Sign in
            </Link>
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
          description="Use a customer or seller account to try checkout."
        />
      </Shell>
    );
  }

  if (isError || !quote) {
    return (
      <Shell>
        <ErrorState title="Unable to load your order" onRetry={() => refetch()} />
      </Shell>
    );
  }

  // After an order, the cart is empty: the confirmation below takes over instead of this message.
  if (quote.cart.itemCount === 0 && !result) {
    return (
      <Shell>
        <EmptyState
          icon={<ShoppingBag />}
          title="Your cart is empty"
          description="Add something to your cart before checking out."
          action={
            <Link href="/shop" className={buttonVariants()}>
              Start shopping
            </Link>
          }
        />
      </Shell>
    );
  }

  const addressId = selectedId ?? quote.address?.id ?? null;
  const cartReady = quote.cart.canCheckout;
  const canPay = cartReady && addressId !== null;
  const blockedReason = !cartReady
    ? "Some items need your attention. Fix them in your cart to continue."
    : addressId === null
      ? "Add a delivery address to continue."
      : null;

  /** The cart, the stock and the quote all changed on the server: refresh everything that shows them. */
  const refreshAfterOrder = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: cartKeys.all }),
      queryClient.invalidateQueries({ queryKey: ["checkout"] }),
      queryClient.invalidateQueries({ queryKey: ["storefront"] }),
    ]);

  const handlePay = async () => {
    if (!addressId) return;
    setNotice(null);

    const fingerprint = `${addressId}|${method}|${quote.total}`;
    if (!attempt.current || attempt.current.fingerprint !== fingerprint) {
      attempt.current = { fingerprint, key: crypto.randomUUID() };
    }

    try {
      const response = await pay.mutateAsync({
        key: attempt.current.key,
        input: {
          addressId,
          method,
          expectedTotal: quote.total,
          simulate: method === "MOCK_CARD" && quote.allowSimulation ? simulate : undefined,
        },
      });
      setResult({ payment: response.payment, order: response.order });
      void refreshAfterOrder();
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.code === "PRICE_CHANGED") {
          const current = (error.details as { currentTotal?: number } | undefined)?.currentTotal;
          setNotice(
            `The total changed${current !== undefined ? ` to ${formatPrice(current)}` : ""} since you opened this page. Please review your order and pay again.`,
          );
          attempt.current = null;
          await refreshAfterOrder();
          return;
        }
        if (error.code === "CART_NOT_READY" || error.code === "STOCK_CHANGED") {
          attempt.current = null;
          await refreshAfterOrder();
          toast.error("Your cart changed", "Some items are no longer available as you chose them.");
          return;
        }
        if (error.code === "IDEMPOTENCY_KEY_REUSED") attempt.current = null;
      }
      // Network errors keep the same key, so pressing Pay again cannot charge twice.
      toast.error("The payment could not be started", error instanceof Error ? error.message : undefined);
    }
  };

  const retry = () => {
    attempt.current = null;
    setResult(null);
  };

  if (result) {
    return (
      <Shell>
        <PaymentResult payment={result.payment} order={result.order} onRetry={retry} />
      </Shell>
    );
  }

  return (
    <Shell>
      {notice && (
        <Alert variant="warning" className="mb-6">
          {notice}
        </Alert>
      )}

      <div className="grid gap-8 pb-28 lg:grid-cols-[1fr_22rem] lg:pb-0">
        <div className="space-y-6">
          <Section step={1} title="Delivery address">
            <AddressPicker
              addresses={quote.addresses}
              selectedId={addressId}
              onSelect={setSelectedId}
              onAdd={() => setAddingAddress(true)}
            />
          </Section>

          <Section step={2} title="Payment method">
            <PaymentOptions
              options={quote.paymentMethods}
              method={method}
              onMethodChange={setMethod}
              allowSimulation={quote.allowSimulation}
              simulate={simulate}
              onSimulateChange={setSimulate}
            />
          </Section>

          <Section step={3} title="Review your order">
            {!cartReady && (
              <Alert variant="error" className="mb-5">
                Some items cannot be bought right now.{" "}
                <Link href="/cart" className="font-medium underline underline-offset-2">
                  Go to your cart
                </Link>{" "}
                to fix them.
              </Alert>
            )}
            <OrderReview cart={quote.cart} />
          </Section>
        </div>

        <Summary
          quote={quote}
          method={method}
          canPay={canPay}
          paying={pay.isPending}
          onPay={handlePay}
          blockedReason={blockedReason}
        />
      </div>

      {/* Mobile: the total and the pay button stay within reach. */}
      <div className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-4 border-t border-line bg-surface/95 p-4 backdrop-blur lg:hidden">
        <div>
          <p className="text-xs text-muted">Total</p>
          <p className="text-lg font-medium text-ink">{formatPrice(quote.total)}</p>
        </div>
        <PayButton
          quote={quote}
          method={method}
          canPay={canPay}
          paying={pay.isPending}
          onPay={handlePay}
          className="flex-1 sm:flex-none"
        />
      </div>

      {addingAddress && (
        <AddressFormModal onClose={() => setAddingAddress(false)} onSaved={(saved) => setSelectedId(saved.id)} />
      )}
    </Shell>
  );
}