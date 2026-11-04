import { z } from "zod";

const ETHIOPIAN_PHONE = /^(?:\+251|251|0)[79]\d{8}$/;

export const addressSchema = z.object({
  label: z.string().trim().max(30, "At most 30 characters"),
  fullName: z.string().trim().min(2, "Enter the recipient's name").max(80, "At most 80 characters"),
  phone: z.string().trim().regex(ETHIOPIAN_PHONE, "Enter a valid Ethiopian phone number"),
  region: z.string().min(1, "Choose a region"),
  city: z.string().trim().min(2, "Enter the city").max(60, "At most 60 characters"),
  subcity: z.string().trim().max(60, "At most 60 characters"),
  details: z.string().trim().max(200, "At most 200 characters"),
  isDefault: z.boolean(),
});

export type AddressValues = z.infer<typeof addressSchema>;