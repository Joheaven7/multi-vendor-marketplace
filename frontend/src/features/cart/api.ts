import { api } from "@/lib/api-client";
import type { CartData } from "./types";

type CartResponse = { cart: CartData };

export const cartApi = {
  get: () => api.get<CartResponse>("/cart"),
  add: (input: { variantId: string; quantity: number }) => api.post<CartResponse>("/cart/items", input),
  update: (variantId: string, quantity: number) =>
    api.patch<CartResponse>(`/cart/items/${variantId}`, { quantity }),
  remove: (variantId: string) => api.delete<CartResponse>(`/cart/items/${variantId}`),
  clear: () => api.delete<CartResponse>("/cart"),
  acknowledgePrices: () => api.post<CartResponse>("/cart/acknowledge-prices"),
};