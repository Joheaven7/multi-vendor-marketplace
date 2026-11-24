"use client";

import type { MouseEvent } from "react";
import { useRouter } from "next/navigation";
import { Heart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCurrentUser } from "@/features/auth/hooks";
import { cn } from "@/lib/utils";
import { toast } from "@/store/toast-store";
import { useToggleWishlist, useWishlistIds } from "../hooks";

type WishlistButtonProps = {
  productId: string;
  productName: string;
  /** "icon" is the round heart on a product card. "button" is the labelled one on the product page. */
  variant?: "icon" | "button";
  className?: string;
};

export function WishlistButton({ productId, productName, variant = "icon", className }: WishlistButtonProps) {
  const router = useRouter();
  const { data: user } = useCurrentUser();
  const { data: savedIds } = useWishlistIds();
  const toggle = useToggleWishlist();

  const saved = savedIds?.includes(productId) ?? false;

  const handleClick = async (event: MouseEvent) => {
    // The heart sits on a product card: it must not open the product.
    event.preventDefault();
    event.stopPropagation();

    if (!user) {
      toast.info("Sign in to save products");
      const here = window.location.pathname + window.location.search;
      router.push(`/login?next=${encodeURIComponent(here)}`);
      return;
    }
    if (user.role === "ADMIN") {
      toast.info("Admin accounts cannot save products");
      return;
    }

    try {
      await toggle.mutateAsync({ productId, save: !saved });
      toast.success(saved ? "Removed from your wishlist" : "Saved to your wishlist", productName);
    } catch (error) {
      toast.error("Could not update your wishlist", error instanceof Error ? error.message : undefined);
    }
  };

  const label = saved ? `Remove ${productName} from your wishlist` : `Save ${productName} to your wishlist`;

  if (variant === "button") {
    return (
      <Button
        variant="outline"
        size="lg"
        className={className}
        aria-pressed={saved}
        aria-label={label}
        leftIcon={<Heart className={cn("size-5", saved && "fill-current text-danger")} />}
        onClick={handleClick}
      >
        {saved ? "Saved" : "Save"}
      </Button>
    );
  }

  return (
    <button
      type="button"
      aria-pressed={saved}
      aria-label={label}
      onClick={handleClick}
      className={cn(
        "flex size-10 items-center justify-center rounded-full border border-line bg-surface/90 text-ink shadow-soft backdrop-blur transition-colors hover:border-accent",
        saved && "text-danger",
        className,
      )}
    >
      <Heart className={cn("size-5", saved && "fill-current")} aria-hidden />
    </button>
  );
}