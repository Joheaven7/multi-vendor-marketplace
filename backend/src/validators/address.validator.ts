import { z } from "zod";
import { ETHIOPIAN_REGIONS } from "../constants/regions";
import { phoneRule } from "./auth.validator";

const required = (label: string, min: number, max: number) =>
  z
    .string()
    .trim()
    .min(min, `${label} must be at least ${min} characters`)
    .max(max, `${label} must be at most ${max} characters`);

const optional = (label: string, max: number) =>
  z.string().trim().max(max, `${label} must be at most ${max} characters`).optional();

/** Used for both creating and editing an address. */
export const addressSchema = z.object({
  label: optional("Label", 30),
  fullName: required("Full name", 2, 80),
  phone: phoneRule,
  region: z.enum(ETHIOPIAN_REGIONS, { error: "Choose a region" }),
  city: required("City", 2, 60),
  subcity: optional("Subcity", 60),
  details: optional("Details", 200),
  isDefault: z.boolean().optional(),
});

export type AddressInput = z.infer<typeof addressSchema>;