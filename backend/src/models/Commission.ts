import { Schema, model, type Types } from "mongoose";
import { wholeEtb } from "./money";
import { COMMISSION_STATUSES, type CommissionStatus } from "./order-types";

/**
 * The platform's cut of one seller order. The commission is charged on the items only;
 * the delivery fee goes entirely to the seller, who ships.
 *
 *   PENDING   the order was placed
 *   EARNED    the seller order was delivered (this is the platform's real revenue)
 *   CANCELLED the seller order was cancelled or failed
 */
export interface ICommission {
  sellerOrder: Types.ObjectId;
  order: Types.ObjectId;
  seller: Types.ObjectId;
  /** The items subtotal the commission was calculated on. */
  orderAmount: number;
  ratePercent: number;
  commissionAmount: number;
  sellerEarnings: number;
  deliveryFee: number;
  status: CommissionStatus;
  earnedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const commissionSchema = new Schema<ICommission>(
  {
    sellerOrder: { type: Schema.Types.ObjectId, ref: "SellerOrder", required: true, unique: true },
    order: { type: Schema.Types.ObjectId, ref: "Order", required: true },
    seller: { type: Schema.Types.ObjectId, ref: "Seller", required: true },
    orderAmount: wholeEtb,
    ratePercent: { type: Number, required: true, min: 0, max: 50 },
    commissionAmount: wholeEtb,
    sellerEarnings: wholeEtb,
    deliveryFee: wholeEtb,
    status: { type: String, enum: COMMISSION_STATUSES, default: "PENDING" },
    earnedAt: { type: Date },
  },
  { timestamps: true },
);

// A seller's earnings by status, and the platform's revenue over time.
commissionSchema.index({ seller: 1, status: 1 });
commissionSchema.index({ status: 1, earnedAt: -1 });

export const Commission = model<ICommission>("Commission", commissionSchema);