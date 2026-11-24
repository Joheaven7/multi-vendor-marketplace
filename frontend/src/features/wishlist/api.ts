import { api } from "@/lib/api-client";
import type { WishlistPage } from "./types";

export const wishlistApi = {
  ids: () => api.get<{ productIds: string[] }>("/wishlist/ids"),
  list: (page: number) => api.get<WishlistPage>(`/wishlist?page=${page}&limit=12`),
  add: (productId: string) => api.put<{ saved: boolean; count: number }>(`/wishlist/${productId}`),
  remove: (productId: string) => api.delete<{ saved: boolean; count: number }>(`/wishlist/${productId}`),
};