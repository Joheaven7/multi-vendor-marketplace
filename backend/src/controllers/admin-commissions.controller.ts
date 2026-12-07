import type { RequestHandler } from "express";
import { listAdminCommissions } from "../services/admin-commissions.service";
import { sendSuccess } from "../utils/response";

export const list: RequestHandler = async (_req, res) => {
  sendSuccess(res, await listAdminCommissions(res.locals.query));
};