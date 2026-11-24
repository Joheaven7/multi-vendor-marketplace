import { z } from "zod";
import { paginationQuerySchema } from "./common.validator";

export const notificationListQuerySchema = paginationQuerySchema.extend({
  /** Only the ones not read yet. */
  unread: z.preprocess(
    (value) => (value === "true" ? true : value === "false" ? false : value === "" ? undefined : value),
    z.boolean().optional(),
  ),
});

export type NotificationListQuery = z.output<typeof notificationListQuerySchema>;