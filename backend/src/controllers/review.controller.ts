import type { RequestHandler } from "express";
import { getAuthUser } from "../middleware/auth.middleware";
import { getSellerContext } from "../middleware/seller.middleware";
import * as reviewService from "../services/review.service";
import { getIdParam } from "../utils/params";
import { sendSuccess } from "../utils/response";

/* Public */

export const listPublic: RequestHandler = async (req, res) => {
  sendSuccess(res, await reviewService.listProductReviews(String(req.params.slug), res.locals.query));
};

/* The customer's own */

export const mine: RequestHandler = async (req, res) => {
  sendSuccess(res, await reviewService.getReviewState(getAuthUser(req).id, getIdParam(req)));
};

export const create: RequestHandler = async (req, res) => {
  const user = getAuthUser(req);
  const review = await reviewService.createReview({ id: user.id, name: user.name }, getIdParam(req), req.body);
  sendSuccess(res, { review }, 201);
};

export const update: RequestHandler = async (req, res) => {
  sendSuccess(res, { review: await reviewService.updateReview(getAuthUser(req).id, getIdParam(req), req.body) });
};

export const remove: RequestHandler = async (req, res) => {
  await reviewService.deleteReview(getAuthUser(req).id, getIdParam(req));
  sendSuccess(res, { message: "Review deleted" });
};

/* Sellers */

export const sellerList: RequestHandler = async (_req, res) => {
  sendSuccess(res, await reviewService.listSellerReviews(getSellerContext(_req).id, res.locals.query));
};

export const sellerReply: RequestHandler = async (req, res) => {
  const review = await reviewService.replyToReview(
    { id: getSellerContext(req).id, userId: getAuthUser(req).id },
    getIdParam(req),
    req.body.text,
  );
  sendSuccess(res, { review });
};

/* Admins */

export const adminList: RequestHandler = async (_req, res) => {
  sendSuccess(res, await reviewService.listAdminReviews(res.locals.query));
};

export const adminVisibility: RequestHandler = async (req, res) => {
  const review = await reviewService.setReviewVisibility(getAuthUser(req).id, getIdParam(req), req.body);
  sendSuccess(res, { review });
};