import type { RequestHandler } from "express";
import { getSellerContext } from "../middleware/seller.middleware";
import { getSellerAnalytics } from "../services/stats/seller-analytics.service";
import { sendSuccess } from "../utils/response";

export const analytics: RequestHandler = async (req, res) => {
  sendSuccess(res, { analytics: await getSellerAnalytics(getSellerContext(req).id, res.locals.query) });
};