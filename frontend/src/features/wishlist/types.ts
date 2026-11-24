import type { PaginationMeta } from "@/features/orders/types";
import type { ProductCardData } from "@/features/storefront/types";

export type WishlistItem = {
  productId: string;
  addedAt: string;
  /** False when the product was hidden or deleted after it was saved. */
  available: boolean;
  product: ProductCardData | null;
};

export type WishlistPage = { items: WishlistItem[]; pagination: PaginationMeta };