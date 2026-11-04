import { Schema, model, type Types } from "mongoose";

export interface ICartItem {
  variant: Types.ObjectId;
  quantity: number;
  /** The final unit price (after discount) when the item was added or last confirmed. */
  priceWhenAdded: number;
  addedAt: Date;
}

export interface ICart {
  user: Types.ObjectId;
  items: ICartItem[];
  createdAt: Date;
  updatedAt: Date;
}

const cartItemSchema = new Schema<ICartItem>(
  {
    variant: { type: Schema.Types.ObjectId, ref: "ProductVariant", required: true },
    quantity: { type: Number, required: true, min: 1 },
    priceWhenAdded: { type: Number, required: true, min: 0 },
    addedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const cartSchema = new Schema<ICart>(
  {
    // One cart per user. Prices are never stored here: they are read live from the variants.
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    items: { type: [cartItemSchema], default: [] },
  },
  { timestamps: true },
);

export const Cart = model<ICart>("Cart", cartSchema);