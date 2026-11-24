import { Types, type ClientSession } from "mongoose";
import { OrderItem } from "../models/OrderItem";
import { Product } from "../models/Product";
import { Review, type IReview } from "../models/Review";
import { Seller } from "../models/Seller";
import { SellerOrder } from "../models/SellerOrder";
import { User } from "../models/User";
import { AppError } from "../utils/AppError";
import { displayName } from "../utils/display-name";
import { buildPaginationMeta, getSkip } from "../utils/pagination";
import { runInTransaction } from "../utils/transaction";
import type {
  AdminReviewQuery,
  ProductReviewListQuery,
  ReviewInput,
  SellerReviewQuery,
  VisibilityInput,
} from "../validators/review.validator";
import { PUBLIC_BASE_FILTER, getActiveCategoryIds } from "./public-catalog";

type ReviewDoc = import("mongoose").HydratedDocument<IReview>;

/* -------------------------------------------------------------------------- */
/*  Shapes                                                                     */
/* -------------------------------------------------------------------------- */

/** What anyone may see. Never an email, never an id of the person. */
export type PublicReviewDTO = {
  id: string;
  rating: number;
  title?: string;
  comment?: string;
  reviewerName: string;
  /** Every review is from someone who received the product. */
  verified: true;
  createdAt: Date;
  editedAt?: Date;
  reply?: { text: string; repliedAt: Date; storeName: string };
};

/** What the author sees: the same, plus whether (and why) an admin hid it. */
export type OwnReviewDTO = PublicReviewDTO & { hidden: boolean; hiddenReason?: string };

function toPublic(review: ReviewDoc, storeName: string): PublicReviewDTO {
  return {
    id: review.id,
    rating: review.rating,
    title: review.title,
    comment: review.comment,
    reviewerName: review.reviewerName,
    verified: true,
    createdAt: review.createdAt,
    editedAt: review.editedAt,
    reply: review.reply
      ? { text: review.reply.text, repliedAt: review.reply.repliedAt, storeName }
      : undefined,
  };
}

const toOwn = (review: ReviewDoc, storeName: string): OwnReviewDTO => ({
  ...toPublic(review, storeName),
  hidden: review.isHidden,
  hiddenReason: review.isHidden ? review.hiddenReason : undefined,
});

async function storeNameOf(sellerId: Types.ObjectId | string): Promise<string> {
  const seller = await Seller.findById(sellerId).select("storeName");
  return seller?.storeName ?? "Seller";
}

/* -------------------------------------------------------------------------- */
/*  The product's rating, always recalculated from the visible reviews          */
/* -------------------------------------------------------------------------- */

const round1 = (value: number) => Math.round(value * 10) / 10;

/** Counts only visible reviews. Runs in the same transaction as the change that needs it. */
export async function recalculateProductRating(productId: Types.ObjectId | string, session?: ClientSession) {
  const rows = await Review.aggregate<{ count: number; sum: number }>([
    { $match: { product: new Types.ObjectId(productId), isHidden: false } },
    { $group: { _id: null, count: { $sum: 1 }, sum: { $sum: "$rating" } } },
  ]).session(session ?? null);

  const count = rows[0]?.count ?? 0;
  const ratingAverage = count > 0 ? round1(rows[0].sum / count) : 0;

  await Product.updateOne({ _id: productId }, { $set: { ratingAverage, ratingCount: count } }, { session });
}

/* -------------------------------------------------------------------------- */
/*  Who may review                                                             */
/* -------------------------------------------------------------------------- */

/** The delivered seller order in which this person received this product, if any. */
async function findDeliveredPurchase(userId: string, productId: string, session?: ClientSession) {
  const delivered = SellerOrder.distinct("_id", { user: userId, status: "DELIVERED" });
  if (session) delivered.session(session);
  const deliveredIds = (await delivered) as Types.ObjectId[];
  if (deliveredIds.length === 0) return null;

  return OrderItem.findOne({ sellerOrder: { $in: deliveredIds }, product: productId }).session(session ?? null);
}

export type ReviewState = {
  /** True when the person received the product and has not reviewed it yet. */
  canReview: boolean;
  reason?: "NOT_PURCHASED";
  review: OwnReviewDTO | null;
};

export async function getReviewState(userId: string, productId: string): Promise<ReviewState> {
  const product = await Product.findOne({ _id: productId, deletedAt: null }).select("seller");
  if (!product) throw AppError.notFound("Product not found");

  const existing = await Review.findOne({ user: userId, product: productId });
  if (existing) return { canReview: false, review: toOwn(existing, await storeNameOf(existing.seller)) };

  const purchase = await findDeliveredPurchase(userId, productId);
  return purchase ? { canReview: true, review: null } : { canReview: false, reason: "NOT_PURCHASED", review: null };
}

/* -------------------------------------------------------------------------- */
/*  Writing, editing and deleting your own review                              */
/* -------------------------------------------------------------------------- */

export async function createReview(
  user: { id: string; name: string },
  productId: string,
  input: ReviewInput,
): Promise<OwnReviewDTO> {
  try {
    return await runInTransaction(async (session) => {
      const product = await Product.findOne({ _id: productId, deletedAt: null }).session(session);
      if (!product) throw AppError.notFound("Product not found");

      const purchase = await findDeliveredPurchase(user.id, productId, session);
      if (!purchase) {
        throw new AppError(403, "NOT_PURCHASED", "You can review a product once you have received it.");
      }

      const [review] = await Review.create(
        [
          {
            product: product._id,
            user: user.id,
            seller: product.seller,
            sellerOrder: purchase.sellerOrder,
            rating: input.rating,
            title: input.title || undefined,
            comment: input.comment || undefined,
            reviewerName: displayName(user.name),
          },
        ],
        { session },
      );

      await recalculateProductRating(product._id, session);
      return toOwn(review, "");
    });
  } catch (error) {
    // The unique (user, product) index: a second review, or two requests at the same moment.
    if ((error as { code?: number }).code === 11000) {
      throw new AppError(409, "ALREADY_REVIEWED", "You have already reviewed this product. You can edit your review.");
    }
    throw error;
  }
}

export async function updateReview(userId: string, reviewId: string, input: ReviewInput): Promise<OwnReviewDTO> {
  return runInTransaction(async (session) => {
    const review = await Review.findOne({ _id: reviewId, user: userId }).session(session);
    if (!review) throw AppError.notFound("Review not found");
    if (review.isHidden) {
      throw new AppError(409, "REVIEW_HIDDEN", "This review was hidden by the marketplace team and cannot be edited.");
    }

    review.rating = input.rating;
    review.title = input.title || undefined;
    review.comment = input.comment || undefined;
    review.editedAt = new Date();
    await review.save({ session });

    await recalculateProductRating(review.product, session);
    return toOwn(review, await storeNameOf(review.seller));
  });
}

export async function deleteReview(userId: string, reviewId: string): Promise<void> {
  await runInTransaction(async (session) => {
    const review = await Review.findOneAndDelete({ _id: reviewId, user: userId }, { session });
    if (!review) throw AppError.notFound("Review not found");

    await recalculateProductRating(review.product, session);
  });
}

/* -------------------------------------------------------------------------- */
/*  The public page of a product                                               */
/* -------------------------------------------------------------------------- */

const SORTS = {
  newest: { createdAt: -1, _id: -1 },
  highest: { rating: -1, createdAt: -1, _id: -1 },
  lowest: { rating: 1, createdAt: -1, _id: -1 },
} as const;

export async function listProductReviews(slug: string, query: ProductReviewListQuery) {
  const { page, limit, sort } = query;

  const activeCategoryIds = await getActiveCategoryIds();
  const product = await Product.findOne({
    slug,
    ...PUBLIC_BASE_FILTER,
    category: { $in: activeCategoryIds },
  }).select("seller");
  if (!product) throw AppError.notFound("Product not found");

  const filter = { product: product._id, isHidden: false };

  const [reviews, total, rows, storeName] = await Promise.all([
    Review.find(filter).sort(SORTS[sort]).skip(getSkip(page, limit)).limit(limit),
    Review.countDocuments(filter),
    Review.aggregate<{ _id: number; count: number }>([
      { $match: filter },
      { $group: { _id: "$rating", count: { $sum: 1 } } },
    ]),
    storeNameOf(product.seller),
  ]);

  const distribution: Record<1 | 2 | 3 | 4 | 5, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let sum = 0;
  for (const row of rows) {
    distribution[row._id as 1 | 2 | 3 | 4 | 5] = row.count;
    sum += row._id * row.count;
  }

  return {
    summary: { average: total > 0 ? round1(sum / total) : 0, count: total, distribution },
    items: reviews.map((review) => toPublic(review, storeName)),
    pagination: buildPaginationMeta(page, limit, total),
  };
}

/* -------------------------------------------------------------------------- */
/*  Sellers                                                                    */
/* -------------------------------------------------------------------------- */

export async function listSellerReviews(sellerId: string, query: SellerReviewQuery) {
  const { page, limit, rating, unanswered } = query;

  // Hidden reviews are the marketplace's business, not the seller's.
  const filter: Record<string, unknown> = { seller: sellerId, isHidden: false };
  if (rating) filter.rating = rating;
  if (unanswered) filter.reply = { $exists: false };

  const [reviews, total, storeName] = await Promise.all([
    Review.find(filter).sort({ createdAt: -1, _id: -1 }).skip(getSkip(page, limit)).limit(limit),
    Review.countDocuments(filter),
    storeNameOf(sellerId),
  ]);

  const products = await Product.find({ _id: { $in: reviews.map((review) => review.product) } }).select(
    "name slug images",
  );
  const productById = new Map(products.map((product) => [product.id, product]));

  return {
    items: reviews.map((review) => {
      const product = productById.get(review.product.toString());
      return {
        ...toPublic(review, storeName),
        product: product
          ? { id: product.id, name: product.name, slug: product.slug, image: product.images[0]?.url ?? null }
          : null,
      };
    }),
    pagination: buildPaginationMeta(page, limit, total),
  };
}

/** One reply per review: sending it again replaces the text. */
export async function replyToReview(
  seller: { id: string; userId: string },
  reviewId: string,
  text: string,
): Promise<PublicReviewDTO> {
  const review = await Review.findOne({ _id: reviewId, seller: seller.id });
  if (!review) throw AppError.notFound("Review not found");
  if (review.isHidden) throw new AppError(409, "REVIEW_HIDDEN", "This review is hidden and cannot be answered.");

  review.reply = { text, repliedAt: new Date(), by: new Types.ObjectId(seller.userId) };
  await review.save();

  return toPublic(review, await storeNameOf(seller.id));
}

/* -------------------------------------------------------------------------- */
/*  Admins                                                                     */
/* -------------------------------------------------------------------------- */

export async function listAdminReviews(query: AdminReviewQuery) {
  const { page, limit, hidden, rating } = query;

  const filter: Record<string, unknown> = {};
  if (hidden !== undefined) filter.isHidden = hidden;
  if (rating) filter.rating = rating;

  const [reviews, total] = await Promise.all([
    Review.find(filter).sort({ createdAt: -1, _id: -1 }).skip(getSkip(page, limit)).limit(limit),
    Review.countDocuments(filter),
  ]);

  const [products, users, sellers] = await Promise.all([
    Product.find({ _id: { $in: reviews.map((review) => review.product) } }).select("name slug"),
    User.find({ _id: { $in: reviews.map((review) => review.user) } }).select("name email"),
    Seller.find({ _id: { $in: reviews.map((review) => review.seller) } }).select("storeName"),
  ]);
  const productById = new Map(products.map((product) => [product.id, product]));
  const userById = new Map(users.map((user) => [user.id, user]));
  const storeById = new Map(sellers.map((seller) => [seller.id, seller.storeName]));

  return {
    items: reviews.map((review) => {
      const product = productById.get(review.product.toString());
      const author = userById.get(review.user.toString());
      return {
        ...toOwn(review, storeById.get(review.seller.toString()) ?? "Seller"),
        product: product ? { id: product.id, name: product.name, slug: product.slug } : null,
        // Admins may see who wrote it, to follow up on abuse.
        author: author ? { id: author.id, name: author.name, email: author.email } : null,
      };
    }),
    pagination: buildPaginationMeta(page, limit, total),
  };
}

/** Hides or shows a review. Hidden reviews leave the public page and the product's average. */
export async function setReviewVisibility(
  adminUserId: string,
  reviewId: string,
  input: VisibilityInput,
): Promise<OwnReviewDTO> {
  return runInTransaction(async (session) => {
    const review = await Review.findById(reviewId).session(session);
    if (!review) throw AppError.notFound("Review not found");

    if (input.hidden) {
      review.isHidden = true;
      review.hiddenReason = input.reason;
      review.hiddenBy = new Types.ObjectId(adminUserId);
      review.hiddenAt = new Date();
    } else {
      review.isHidden = false;
      review.hiddenReason = undefined;
      review.hiddenBy = undefined;
      review.hiddenAt = undefined;
    }
    await review.save({ session });

    await recalculateProductRating(review.product, session);
    return toOwn(review, await storeNameOf(review.seller));
  });
}