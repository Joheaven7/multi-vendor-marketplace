import type { RequestHandler } from "express";
import { getAuthUser } from "../middleware/auth.middleware";
import { getSellerContext } from "../middleware/seller.middleware";
import * as orderActions from "../services/orders/order-actions.service";
import * as orderReadService from "../services/orders/order-read.service";
import { getIdParam } from "../utils/params";
import { sendSuccess } from "../utils/response";

export const list: RequestHandler = async (req, res) => {
  sendSuccess(res, await orderReadService.listSellerOrders(getSellerContext(req).id, res.locals.query));
};

export const get: RequestHandler = async (req, res) => {
  const order = await orderReadService.getSellerOrder(getSellerContext(req).id, getIdParam(req));
  sendSuccess(res, { order });
};

/** PATCH /api/seller/orders/:id/status */
export const updateStatus: RequestHandler = async (req, res) => {
  const order = await orderActions.updateSellerOrderStatus(
    { id: getSellerContext(req).id, userId: getAuthUser(req).id },
    getIdParam(req),
    req.body,
  );
  sendSuccess(res, { order });
};