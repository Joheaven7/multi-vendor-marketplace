import { Schema, model } from "mongoose";

/** One document (key "marketplace") that holds the marketplace-wide numbers. */
export interface ISettings {
  key: string;
  /** Flat delivery fee for each seller order, in whole ETB. */
  deliveryFee: number;
  /** Platform commission in percent. Used from Phase 6. */
  commissionRatePercent: number;
  createdAt: Date;
  updatedAt: Date;
}

const settingsSchema = new Schema<ISettings>(
  {
    key: { type: String, required: true, unique: true },
    deliveryFee: {
      type: Number,
      required: true,
      min: 0,
      max: 100_000,
      validate: { validator: Number.isInteger, message: "Delivery fee must be a whole number of ETB" },
    },
    commissionRatePercent: { type: Number, required: true, min: 0, max: 50 },
  },
  { timestamps: true },
);

export const Settings = model<ISettings>("Settings", settingsSchema);