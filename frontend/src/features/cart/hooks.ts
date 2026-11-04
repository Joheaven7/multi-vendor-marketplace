"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCurrentUser } from "@/features/auth/hooks";
import { cartApi } from "./api";
import type { CartData } from "./types";

export const cartKeys = { all: ["cart"] as const };

/** The signed-in shopper's cart. Admin accounts cannot shop, so nothing is loaded for them. */
export function useCart() {
  const { data: user } = useCurrentUser();

  return useQuery({
    queryKey: cartKeys.all,
    queryFn: async () => (await cartApi.get()).cart,
    enabled: Boolean(user) && user?.role !== "ADMIN",
    staleTime: 30_000,
    // Stock and prices can change while the tab is in the background.
    refetchOnWindowFocus: true,
  });
}

/** Every cart change returns the whole updated cart, which replaces the cached one. */
function useCartMutation<TVariables>(action: (variables: TVariables) => Promise<{ cart: CartData }>) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: action,
    onSuccess: ({ cart }) => queryClient.setQueryData(cartKeys.all, cart),
  });
}

export const useAddToCart = () => useCartMutation(cartApi.add);

export const useUpdateCartItem = () =>
  useCartMutation(({ variantId, quantity }: { variantId: string; quantity: number }) =>
    cartApi.update(variantId, quantity),
  );

export const useRemoveCartItem = () => useCartMutation((variantId: string) => cartApi.remove(variantId));

export const useClearCart = () => useCartMutation(() => cartApi.clear());

export const useAcknowledgePrices = () => useCartMutation(() => cartApi.acknowledgePrices());