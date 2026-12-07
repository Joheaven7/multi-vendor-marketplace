import { z } from "zod";
import { ROLES, USER_STATUSES } from "../models/User";
import { paginationQuerySchema } from "./common.validator";

const blankToUndefined = (value: unknown) => (value === "" ? undefined : value);

export const adminUserListQuerySchema = paginationQuerySchema.extend({
  role: z.preprocess(blankToUndefined, z.enum(ROLES).optional()),
  status: z.preprocess(blankToUndefined, z.enum(USER_STATUSES).optional()),
  search: z.preprocess(blankToUndefined, z.string().trim().max(80).optional()),
});

export type AdminUserListQuery = z.output<typeof adminUserListQuerySchema>;
