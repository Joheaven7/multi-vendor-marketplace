import type { Request, RequestHandler } from "express";
import * as cartService from "../services/cart.service";
import { getAuthUser } from "../middleware/auth.middleware";
import { sendSuccess } from "../utils/response";

const variantIdOf = (req: Request) => (req.params as { variantId: string }).variantId;

export const get: RequestHandler = async (req, res) => {
  sendSuccess(res, { cart: await cartService.loadCartView(getAuthUser(req).id) });
};

export const addItem: RequestHandler = async (req, res) => {
  sendSuccess(res, { cart: await cartService.addItem(getAuthUser(req).id, req.body) });
};

export const updateItem: RequestHandler = async (req, res) => {
  const cart = await cartService.updateItem(getAuthUser(req).id, variantIdOf(req), req.body.quantity);
  sendSuccess(res, { cart });
};

export const removeItem: RequestHandler = async (req, res) => {
  sendSuccess(res, { cart: await cartService.removeItem(getAuthUser(req).id, variantIdOf(req)) });
};

export const clear: RequestHandler = async (req, res) => {
  sendSuccess(res, { cart: await cartService.clearCart(getAuthUser(req).id) });
};

export const acknowledgePrices: RequestHandler = async (req, res) => {
  sendSuccess(res, { cart: await cartService.acknowledgePrices(getAuthUser(req).id) });
};