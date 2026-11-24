import type { RequestHandler } from "express";
import { getSellerContext } from "../middleware/seller.middleware";
import * as sellerStats from "../services/stats/seller-stats.service";
import { sendSuccess } from "../utils/response";

export const dashboard: RequestHandler = async (req, res) => {
  sendSuccess(res, { dashboard: await sellerStats.getSellerDashboard(getSellerContext(req).id, res.locals.query) });
};

export const earnings: RequestHandler = async (req, res) => {
  sendSuccess(res, await sellerStats.getSellerEarnings(getSellerContext(req).id, res.locals.query));
};