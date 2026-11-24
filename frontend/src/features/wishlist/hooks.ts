"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCurrentUser } from "@/features/auth/hooks";
import { wishlistApi } from "./api";

export const wishlistKeys = {
  ids: ["wishlist", "ids"] as const,
  list: (page: number) => ["wishlist", "list", page] as const,
};

function useCanUseWishlist() {
  const { data: user } = useCurrentUser();
  return Boolean(user) && user?.role !== "ADMIN";
}

/** The ids of every saved product. Every heart on the page shares this one request. */
export function useWishlistIds() {
  const enabled = useCanUseWishlist();

  return useQuery({
    queryKey: wishlistKeys.ids,
    queryFn: async () => (await wishlistApi.ids()).productIds,
    enabled,
    staleTime: 60_000,
    refetchOnWindowFocus: true,
  });
}

export function useWishlist(page: number) {
  const enabled = useCanUseWishlist();

  return useQuery({
    queryKey: wishlistKeys.list(page),
    queryFn: () => wishlistApi.list(page),
    enabled,
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: true,
  });
}

/** Saves or removes a product. The heart changes at once and goes back if the server refuses. */
export function useToggleWishlist() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ productId, save }: { productId: string; save: boolean }) =>
      save ? wishlistApi.add(productId) : wishlistApi.remove(productId),

    onMutate: async ({ productId, save }) => {
      await queryClient.cancelQueries({ queryKey: wishlistKeys.ids });
      const previous = queryClient.getQueryData<string[]>(wishlistKeys.ids);

      queryClient.setQueryData<string[]>(wishlistKeys.ids, (old = []) =>
        save ? [productId, ...old.filter((id) => id !== productId)] : old.filter((id) => id !== productId),
      );
      return { previous };
    },

    onError: (_error, _variables, context) => {
      if (context?.previous) queryClient.setQueryData(wishlistKeys.ids, context.previous);
    },

    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: wishlistKeys.ids });
      void queryClient.invalidateQueries({ queryKey: ["wishlist", "list"] });
    },
  });
}