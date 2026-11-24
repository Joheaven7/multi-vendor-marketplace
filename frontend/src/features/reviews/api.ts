import { api } from "@/lib/api-client";
import type { PaginationMeta } from "@/features/orders/types";
import type {
  AdminReview,
  AdminReviewQuery,
  OwnReview,
  ProductReviews,
  PublicReview,
  ReviewInput,
  ReviewSort,
  ReviewState,
  SellerReview,
  SellerReviewQuery,
} from "./types";

type Page<T> = { items: T[]; pagination: PaginationMeta };

export const reviewsApi = {
  list: (slug: string, sort: ReviewSort, page: number) =>
    api.get<ProductReviews>(`/products/${slug}/reviews?sort=${sort}&page=${page}&limit=5`),

  mine: (productId: string) => api.get<ReviewState>(`/products/${productId}/reviews/me`),

  create: (productId: string, input: ReviewInput) =>
    api.post<{ review: OwnReview }>(`/products/${productId}/reviews`, input),

  update: (reviewId: string, input: ReviewInput) => api.put<{ review: OwnReview }>(`/reviews/${reviewId}`, input),

  remove: (reviewId: string) => api.delete<{ message: string }>(`/reviews/${reviewId}`),

  sellerList: ({ rating, unanswered, page }: SellerReviewQuery) => {
    const params = new URLSearchParams({ page: String(page), limit: "10" });
    if (rating) params.set("rating", String(rating));
    if (unanswered) params.set("unanswered", "true");
    return api.get<Page<SellerReview>>(`/seller/reviews?${params.toString()}`);
  },

  reply: (reviewId: string, text: string) =>
    api.put<{ review: PublicReview }>(`/seller/reviews/${reviewId}/reply`, { text }),

  adminList: ({ hidden, rating, page }: AdminReviewQuery) => {
    const params = new URLSearchParams({ page: String(page), limit: "10" });
    if (hidden !== undefined) params.set("hidden", String(hidden));
    if (rating) params.set("rating", String(rating));
    return api.get<Page<AdminReview>>(`/admin/reviews?${params.toString()}`);
  },

  /** Hiding needs a reason. The author sees it. */
  setVisibility: (reviewId: string, hidden: boolean, reason?: string) =>
    api.patch<{ review: OwnReview }>(
      `/admin/reviews/${reviewId}/visibility`,
      hidden ? { hidden, reason } : { hidden },
    ),
};