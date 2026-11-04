"use client";

import { usePathname, useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useCurrentUser } from "@/features/auth/hooks";
import { toast } from "@/store/toast-store";
import { useAddToCart } from "../hooks";

type AddToCartButtonProps = {
  variantId?: string;
  quantity: number;
  disabled?: boolean;
  label?: string;
  productName: string;
  className?: string;
};

export function AddToCartButton({
  variantId,
  quantity,
  disabled,
  label = "Add to cart",
  productName,
  className,
}: AddToCartButtonProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { data: user, isLoading } = useCurrentUser();
  const add = useAddToCart();

  const handleClick = async () => {
    if (!variantId) return;

    // The cart belongs to an account: send visitors to sign in, then back to this product.
    if (!user) {
      toast.info("Sign in to add items to your cart");
      router.push(`/login?next=${encodeURIComponent(pathname)}`);
      return;
    }
    if (user.role === "ADMIN") {
      toast.info("Admin accounts cannot shop");
      return;
    }

    try {
      await add.mutateAsync({ variantId, quantity });
      toast.success("Added to cart", productName);
    } catch (error) {
      toast.error("Could not add to cart", error instanceof Error ? error.message : undefined);
    }
  };

  return (
    <Button
      size="lg"
      className={className}
      disabled={disabled || isLoading}
      loading={add.isPending}
      onClick={handleClick}
    >
      {label}
    </Button>
  );
}