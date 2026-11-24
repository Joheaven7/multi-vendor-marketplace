import type { RequestHandler } from "express";
import { getAuthUser } from "../middleware/auth.middleware";
import * as wishlistService from "../services/wishlist.service";
import { getIdParam } from "../utils/params";
import { sendSuccess } from "../utils/response";

export const ids: RequestHandler = async (req, res) => {
  sendSuccess(res, { productIds: await wishlistService.listWishlistIds(getAuthUser(req).id) });
};

export const list: RequestHandler = async (req, res) => {
  sendSuccess(res, await wishlistService.listWishlist(getAuthUser(req).id, res.locals.query));
};

/** PUT /api/wishlist/:id (the id is the product's) */
export const add: RequestHandler = async (req, res) => {
  sendSuccess(res, await wishlistService.addToWishlist(getAuthUser(req).id, getIdParam(req)));
};

export const remove: RequestHandler = async (req, res) => {
  sendSuccess(res, await wishlistService.removeFromWishlist(getAuthUser(req).id, getIdParam(req)));
};