import { z } from "zod";

export const settingsSchema = z.object({
  deliveryFee: z
    .number()
    .int("Delivery fee must be a whole number of ETB")
    .min(0, "Delivery fee cannot be negative")
    .max(100_000),
  commissionRatePercent: z
    .number()
    .min(0, "Commission cannot be negative")
    .max(50, "Commission cannot be more than 50%"),
});

export type SettingsInput = z.infer<typeof settingsSchema>;