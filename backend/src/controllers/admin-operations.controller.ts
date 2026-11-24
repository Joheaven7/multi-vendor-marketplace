import type { RequestHandler } from "express";
import { getAuthUser } from "../middleware/auth.middleware";
import * as adminOrders from "../services/orders/admin-order.service";
import * as adminStats from "../services/stats/admin-stats.service";
import { getIdParam } from "../utils/params";
import { sendSuccess } from "../utils/response";

export const dashboard: RequestHandler = async (_req, res) => {
  sendSuccess(res, { dashboard: await adminStats.getAdminDashboard(res.locals.query) });
};

export const listOrders: RequestHandler = async (_req, res) => {
  sendSuccess(res, await adminOrders.listAdminOrders(res.locals.query));
};

export const getOrder: RequestHandler = async (req, res) => {
  sendSuccess(res, { order: await adminOrders.getAdminOrder(getIdParam(req)) });
};

/** PATCH /api/admin/seller-orders/:id/status */
export const updateStatus: RequestHandler = async (req, res) => {
  const order = await adminOrders.updateAdminSellerOrderStatus(getAuthUser(req).id, getIdParam(req), req.body);
  sendSuccess(res, { order });
};