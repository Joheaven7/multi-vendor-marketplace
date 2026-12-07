import { z } from "zod";
import { phoneRule } from "./auth.validator";
import { paginationQuerySchema } from "./common.validator";

const requiredText = (label: string, min: number, max: number) =>
  z
    .string()
    .trim()
    .min(min, `${label} must be at least ${min} characters`)
    .max(max, `${label} must be at most ${max} characters`);

const blankToUndefined = (value: unknown) => (value === "" ? undefined : value);

export const COMMISSION_STATUSES = ["PENDING", "EARNED", "CANCELLED"] as const;

export const adminCommissionQuerySchema = paginationQuerySchema.extend({
  status: z.preprocess(blankToUndefined, z.enum(COMMISSION_STATUSES).optional()),
});

export const storeProfileSchema = z.object({
  storeName: requiredText("Store name", 3, 60),
  description: z.string().trim().max(500, "Description must be at most 500 characters"),
});

export const sellerSettingsSchema = z.object({
  businessName: requiredText("Business name", 2, 100),
  phone: phoneRule,
  tinNumber: z
    .string()
    .trim()
    .regex(/^(\d{10})?$/, "TIN must be 10 digits, or left empty")
    .transform((value) => value || undefined),
  address: z.object({
    region: requiredText("Region", 2, 60),
    city: requiredText("City", 2, 60),
    subcity: z.string().trim().max(60).transform((value) => value || undefined),
    details: z.string().trim().max(200).transform((value) => value || undefined),
  }),
});

export type AdminCommissionQuery = z.output<typeof adminCommissionQuerySchema>;
export type StoreProfileInput = z.output<typeof storeProfileSchema>;
export type SellerSettingsInput = z.output<typeof sellerSettingsSchema>;