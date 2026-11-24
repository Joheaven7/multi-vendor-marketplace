import { Schema, model, type Types } from "mongoose";

export interface IReviewReply {
  text: string;
  repliedAt: Date;
  /** The seller's user account. */
  by: Types.ObjectId;
}

export interface IReview {
  product: Types.ObjectId;
  user: Types.ObjectId;
  /** Copied from the product, so a seller's reviews need no join. */
  seller: Types.ObjectId;
  /** The delivered seller order that made this a verified purchase. */
  sellerOrder: Types.ObjectId;
  /** 1 to 5, whole numbers. */
  rating: number;
  title?: string;
  comment?: string;
  /** "Hanna B.": the only name ever shown publicly. */
  reviewerName: string;
  isHidden: boolean;
  hiddenReason?: string;
  hiddenBy?: Types.ObjectId;
  hiddenAt?: Date;
  reply?: IReviewReply;
  editedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const replySchema = new Schema<IReviewReply>(
  {
    text: { type: String, required: true, trim: true, maxlength: 500 },
    repliedAt: { type: Date, default: Date.now },
    by: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { _id: false },
);

const reviewSchema = new Schema<IReview>(
  {
    product: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    seller: { type: Schema.Types.ObjectId, ref: "Seller", required: true },
    sellerOrder: { type: Schema.Types.ObjectId, ref: "SellerOrder", required: true },
    rating: {
      type: Number,
      required: true,
      min: 1,
      max: 5,
      validate: { validator: Number.isInteger, message: "The rating must be a whole number" },
    },
    title: { type: String, trim: true, maxlength: 100 },
    comment: { type: String, trim: true, maxlength: 1000 },
    reviewerName: { type: String, required: true },
    isHidden: { type: Boolean, default: false },
    hiddenReason: { type: String, maxlength: 300 },
    hiddenBy: { type: Schema.Types.ObjectId, ref: "User" },
    hiddenAt: { type: Date },
    reply: { type: replySchema },
    editedAt: { type: Date },
  },
  { timestamps: true },
);

// One review per person per product. This index is what makes "already reviewed" race-proof.
reviewSchema.index({ user: 1, product: 1 }, { unique: true });
// A product's public review list, newest first or by rating.
reviewSchema.index({ product: 1, isHidden: 1, createdAt: -1 });
reviewSchema.index({ product: 1, isHidden: 1, rating: -1, createdAt: -1 });
// A seller's reviews, and the admin's moderation list.
reviewSchema.index({ seller: 1, isHidden: 1, createdAt: -1 });
reviewSchema.index({ isHidden: 1, createdAt: -1 });

export const Review = model<IReview>("Review", reviewSchema);