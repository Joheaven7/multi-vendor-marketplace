import type { RequestHandler } from "express";
import { getSellerContext } from "../middleware/seller.middleware";
import * as profile from "../services/seller-profile.service";
import { sendSuccess } from "../utils/response";

export const getStore: RequestHandler = async (req, res) => {
  sendSuccess(res, { store: await profile.getStoreProfile(getSellerContext(req).id) });
};

export const updateStore: RequestHandler = async (req, res) => {
  sendSuccess(res, { store: await profile.updateStoreProfile(getSellerContext(req).id, req.body) });
};

export const getSettings: RequestHandler = async (req, res) => {
  sendSuccess(res, { settings: await profile.getSellerSettings(getSellerContext(req).id) });
};

export const updateSettings: RequestHandler = async (req, res) => {
  sendSuccess(res, { settings: await profile.updateSellerSettings(getSellerContext(req).id, req.body) });
};