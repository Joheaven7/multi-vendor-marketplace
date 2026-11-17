import type { RequestHandler } from "express";
import * as orderActions from "../services/orders/order-actions.service";
import * as orderReadService from "../services/orders/order-read.service";
import { getAuthUser } from "../middleware/auth.middleware";
import { getIdParam } from "../utils/params";
import { sendSuccess } from "../utils/response";

export const list: RequestHandler = async (req, res) => {
  sendSuccess(res, await orderReadService.listCustomerOrders(getAuthUser(req).id, res.locals.query));
};

export const get: RequestHandler = async (req, res) => {
  sendSuccess(res, { order: await orderReadService.getCustomerOrder(getAuthUser(req).id, getIdParam(req)) });
};

/** POST /api/seller-orders/:id/cancel: the customer cancels one seller's part of their order. */
export const cancel: RequestHandler = async (req, res) => {
  const order = await orderActions.cancelSellerOrderAsCustomer(
    getAuthUser(req).id,
    getIdParam(req),
    req.body.reason,
  );
  sendSuccess(res, { order });
};