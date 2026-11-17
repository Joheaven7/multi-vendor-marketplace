import { Schema, model, type Types } from "mongoose";
import { wholeEtb } from "./money";

/** One line of an order. Everything shown to the customer is copied here, so later edits change nothing. */
export interface IOrderItem {
  order: Types.ObjectId;
  sellerOrder: Types.ObjectId;
  seller: Types.ObjectId;
  product: Types.ObjectId;
  variant: Types.ObjectId;
  productName: string;
  productSlug: string;
  image?: string;
  /** e.g. "Black / M". Empty for products without options. */
  optionSummary: string;
  sku: string;
  /** Price before the discount. */
  unitPrice: number;
  discountPercent: number;
  /** Price after the discount, which is what the customer paid per unit. */
  unitFinalPrice: number;
  quantity: number;
  lineTotal: number;
  createdAt: Date;
  updatedAt: Date;
}

const orderItemSchema = new Schema<IOrderItem>(
  {
    order: { type: Schema.Types.ObjectId, ref: "Order", required: true },
    sellerOrder: { type: Schema.Types.ObjectId, ref: "SellerOrder", required: true },
    seller: { type: Schema.Types.ObjectId, ref: "Seller", required: true },
    product: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    variant: { type: Schema.Types.ObjectId, ref: "ProductVariant", required: true },
    productName: { type: String, required: true },
    productSlug: { type: String, required: true },
    image: { type: String },
    optionSummary: { type: String, default: "" },
    sku: { type: String, required: true },
    unitPrice: wholeEtb,
    discountPercent: { type: Number, required: true, min: 0, max: 90 },
    unitFinalPrice: wholeEtb,
    quantity: {
      type: Number,
      required: true,
      min: 1,
      validate: { validator: Number.isInteger, message: "Quantity must be a whole number" },
    },
    lineTotal: wholeEtb,
  },
  { timestamps: true },
);

orderItemSchema.index({ order: 1 });
orderItemSchema.index({ sellerOrder: 1 });
orderItemSchema.index({ seller: 1, createdAt: -1 });

export const OrderItem = model<IOrderItem>("OrderItem", orderItemSchema);