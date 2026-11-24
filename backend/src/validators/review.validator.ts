import { z } from "zod";
import { paginationQuerySchema } from "./common.validator";

const blankToUndefined = (value: unknown) => (value === "" ? undefined : value);

const optionalText = (max: number) =>
  z.preprocess(blankToUndefined, z.string().trim().max(max, `At most ${max} characters`).optional());

const optionalBoolean = z.preprocess(
  (value) => (value === "true" ? true : value === "false" ? false : value === "" ? undefined : value),
  z.boolean().optional(),
);

const optionalRating = z.preprocess(
  blankToUndefined,
  z.coerce.number().int("Use a whole number").min(1).max(5).optional(),
);

export const reviewInputSchema = z.object({
  rating: z
    .number({ error: "Choose a rating from 1 to 5" })
    .int("Choose a rating from 1 to 5")
    .min(1, "Choose a rating from 1 to 5")
    .max(5, "Choose a rating from 1 to 5"),
  title: optionalText(100),
  comment: optionalText(1000),
});

export const REVIEW_SORTS = ["newest", "highest", "lowest"] as const;

export const productReviewListQuerySchema = paginationQuerySchema.extend({
  sort: z.preprocess(blankToUndefined, z.enum(REVIEW_SORTS).default("newest")),
});

export const replySchema = z.object({
  text: z.string({ error: "Write your reply" }).trim().min(1, "Write your reply").max(500, "At most 500 characters"),
});

export const visibilitySchema = z
  .object({
    hidden: z.boolean({ error: "Say whether the review is hidden" }),
    reason: optionalText(300),
  })
  // An admin hiding a review must say why. The author sees the reason.
  .refine((value) => !value.hidden || Boolean(value.reason), {
    message: "Write the reason for hiding this review",
    path: ["reason"],
  });

export const sellerReviewQuerySchema = paginationQuerySchema.extend({
  rating: optionalRating,
  /** Only the reviews the seller has not answered yet. */
  unanswered: optionalBoolean,
});

export const adminReviewQuerySchema = paginationQuerySchema.extend({
  hidden: optionalBoolean,
  rating: optionalRating,
});

export type ReviewInput = z.output<typeof reviewInputSchema>;
export type ProductReviewListQuery = z.output<typeof productReviewListQuerySchema>;
export type SellerReviewQuery = z.output<typeof sellerReviewQuerySchema>;
export type AdminReviewQuery = z.output<typeof adminReviewQuerySchema>;
export type VisibilityInput = z.output<typeof visibilitySchema>;