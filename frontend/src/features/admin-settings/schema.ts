import { z } from "zod";

export const settingsSchema = z.object({
  deliveryFee: z
    .number({ error: "Enter the delivery fee" })
    .int("Use whole ETB, without cents")
    .min(0, "The delivery fee cannot be negative")
    .max(100_000, "That is too high"),
  commissionRatePercent: z
    .number({ error: "Enter the commission rate" })
    .min(0, "The commission cannot be negative")
    .max(50, "The commission cannot be more than 50%"),
});

export type SettingsValues = z.infer<typeof settingsSchema>;