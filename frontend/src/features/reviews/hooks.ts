"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCurrentUser } from "@/features/auth/hooks";
import { isStoreInactive } from "@/features/seller-orders/hooks";
import { reviewsApi } from "./api";
import type { AdminReviewQuery, ReviewInput, ReviewSort, SellerReviewQuery } from "./types";

/** A review changes the product's average, so product pages and cards are refreshed too. */
function useRefreshReviews() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["reviews"] }),
      queryClient.invalidateQueries({ queryKey: ["storefront"] }),
    ]);
}

/* ------------------------------ the product page ----------------------------- */

export function useProductReviews(slug: string, sort: ReviewSort, page: number) {
  return useQuery({
    queryKey: ["reviews", "list", slug, sort, page],
    queryFn: () => reviewsApi.list(slug, sort, page),
    placeholderData: keepPreviousData,
  });
}

/** Whether the signed-in person may review this product, and their review if they wrote one. */
export function useMyReview(productId: string) {
  const { data: user } = useCurrentUser();

  return useQuery({
    queryKey: ["reviews", "mine", productId],
    queryFn: () => reviewsApi.mine(productId),
    enabled: Boolean(user) && user?.role !== "ADMIN",
  });
}

export function useSaveReview() {
  const refresh = useRefreshReviews();

  return useMutation({
    mutationFn: ({ productId, existingId, input }: { productId: string; existingId?: string; input: ReviewInput }) =>
      existingId ? reviewsApi.update(existingId, input) : reviewsApi.create(productId, input),
    onSuccess: refresh,
  });
}

export function useDeleteReview() {
  const refresh = useRefreshReviews();

  return useMutation({
    mutationFn: (reviewId: string) => reviewsApi.remove(reviewId),
    onSuccess: refresh,
  });
}

/* ---------------------------------- sellers ---------------------------------- */

export function useSellerReviews(query: SellerReviewQuery) {
  const { data: user } = useCurrentUser();

  return useQuery({
    queryKey: ["reviews", "seller", query],
    queryFn: () => reviewsApi.sellerList(query),
    enabled: user?.role === "SELLER",
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: true,
    retry: (count, error) => !isStoreInactive(error) && count < 2,
  });
}

export function useReplyToReview() {
  const refresh = useRefreshReviews();

  return useMutation({
    mutationFn: ({ reviewId, text }: { reviewId: string; text: string }) => reviewsApi.reply(reviewId, text),
    onSuccess: refresh,
  });
}

/* ----------------------------------- admins ---------------------------------- */

export function useAdminReviews(query: AdminReviewQuery) {
  const { data: user } = useCurrentUser();

  return useQuery({
    queryKey: ["reviews", "admin", query],
    queryFn: () => reviewsApi.adminList(query),
    enabled: user?.role === "ADMIN",
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: true,
  });
}

export function useSetReviewVisibility() {
  const refresh = useRefreshReviews();

  return useMutation({
    mutationFn: ({ reviewId, hidden, reason }: { reviewId: string; hidden: boolean; reason?: string }) =>
      reviewsApi.setVisibility(reviewId, hidden, reason),
    onSuccess: refresh,
  });
}