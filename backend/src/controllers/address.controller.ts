import type { RequestHandler } from "express";
import * as addressService from "../services/address.service";
import { getAuthUser } from "../middleware/auth.middleware";
import { getIdParam } from "../utils/params";
import { sendSuccess } from "../utils/response";

export const list: RequestHandler = async (req, res) => {
  sendSuccess(res, { addresses: await addressService.listAddresses(getAuthUser(req).id) });
};

export const create: RequestHandler = async (req, res) => {
  sendSuccess(res, { address: await addressService.createAddress(getAuthUser(req).id, req.body) }, 201);
};

export const update: RequestHandler = async (req, res) => {
  const address = await addressService.updateAddress(getAuthUser(req).id, getIdParam(req), req.body);
  sendSuccess(res, { address });
};

export const setDefault: RequestHandler = async (req, res) => {
  const address = await addressService.setDefaultAddress(getAuthUser(req).id, getIdParam(req));
  sendSuccess(res, { address });
};

export const remove: RequestHandler = async (req, res) => {
  await addressService.deleteAddress(getAuthUser(req).id, getIdParam(req));
  sendSuccess(res, { message: "Address deleted" });
};