import { Schema, model, type Types } from "mongoose";
import { ETHIOPIAN_REGIONS } from "../constants/regions";

export interface IAddress {
  user: Types.ObjectId;
  label?: string;
  fullName: string;
  phone: string;
  region: string;
  city: string;
  subcity?: string;
  details?: string;
  isDefault: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const addressSchema = new Schema<IAddress>(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    label: { type: String, trim: true, maxlength: 30 },
    fullName: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    phone: { type: String, required: true, trim: true },
    region: { type: String, required: true, enum: ETHIOPIAN_REGIONS },
    city: { type: String, required: true, trim: true, minlength: 2, maxlength: 60 },
    subcity: { type: String, trim: true, maxlength: 60 },
    details: { type: String, trim: true, maxlength: 200 },
    isDefault: { type: Boolean, default: false },
  },
  { timestamps: true },
);

// A customer's address book: default first, then newest.
addressSchema.index({ user: 1, isDefault: -1, createdAt: -1 });

export const Address = model<IAddress>("Address", addressSchema);