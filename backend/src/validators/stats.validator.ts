import { z } from "zod";
import { paginationQuerySchema } from "./common.validator";

export const DASHBOARD_PERIODS = [7, 30, 90] as const;

/** ?days=7|30|90 (30 when left out). */
export const dashboardQuerySchema = z.object({
  days: z.preprocess(
    (value) => (value === undefined || value === "" ? 30 : value),
    z.coerce.number().int().refine((days) => (DASHBOARD_PERIODS as readonly number[]).includes(days), {
      message: "Choose 7, 30 or 90 days",
    }),
  ),
});

export const earningsQuerySchema = paginationQuerySchema.extend({
  status: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.enum(["PENDING", "EARNED", "CANCELLED"]).optional(),
  ),
});

export type DashboardQuery = z.output<typeof dashboardQuerySchema>;
export type EarningsQuery = z.output<typeof earningsQuerySchema>;