import type { RequestHandler } from "express";
import * as checkoutService from "../services/checkout.service";
import { getAuthUser } from "../middleware/auth.middleware";
import { sendSuccess } from "../utils/response";

export const quote: RequestHandler = async (req, res) => {
  const result = await checkoutService.getQuote(getAuthUser(req).id, res.locals.query.addressId);
  sendSuccess(res, { quote: result });
};

export const pay: RequestHandler = async (req, res) => {
  const user = getAuthUser(req);
  const { payment, order, replayed } = await checkoutService.checkout(
    { id: user.id, name: user.name, email: user.email },
    req.body,
    req.get("idempotency-key"),
  );

  // 201 for a new payment, 200 when the same request is repeated.
  sendSuccess(res, { payment, order, replayed }, replayed ? 200 : 201);
};