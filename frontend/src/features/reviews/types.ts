import type { PaginationMeta } from "@/features/orders/types";

export type ReviewSort = "newest" | "highest" | "lowest";

export type ReviewReply = { text: string; repliedAt: string; storeName: string };

/** What anyone may see: the author is only ever "Hanna B.". */
export type PublicReview = {
  id: string;
  rating: number;
  title?: string;
  comment?: string;
  reviewerName: string;
  /** Every review is from someone who received the product. */
  verified: true;
  createdAt: string;
  editedAt?: string;
  reply?: ReviewReply;
};

/** The author's own view: the same, plus whether an admin hid it and why. */
export type OwnReview = PublicReview & { hidden: boolean; hiddenReason?: string };

export type ReviewSummary = {
  average: number;
  count: number;
  distribution: Record<1 | 2 | 3 | 4 | 5, number>;
};

export type ProductReviews = {
  summary: ReviewSummary;
  items: PublicReview[];
  pagination: PaginationMeta;
};

/** What the server says about the signed-in person and one product. */
export type ReviewState = {
  /** True when the person received the product and has not reviewed it yet. */
  canReview: boolean;
  reason?: "NOT_PURCHASED";
  review: OwnReview | null;
};

export type ReviewInput = { rating: number; title?: string; comment?: string };

export type SellerReview = PublicReview & {
  product: { id: string; name: string; slug: string; image: string | null } | null;
};

export type AdminReview = OwnReview & {
  product: { id: string; name: string; slug: string } | null;
  author: { id: string; name: string; email: string } | null;
};

export type SellerReviewQuery = { rating?: number; unanswered?: boolean; page: number };
export type AdminReviewQuery = { hidden?: boolean; rating?: number; page: number };