import type { RequestHandler } from "express";
import { getAuthUser } from "../middleware/auth.middleware";
import * as adminUserService from "../services/admin-user.service";
import { getIdParam } from "../utils/params";
import { sendSuccess } from "../utils/response";

export const listUsers: RequestHandler = async (_req, res) => {
  const result = await adminUserService.listUsers(res.locals.query);
  sendSuccess(res, result);
};

export const suspendUser: RequestHandler = async (req, res) => {
  const user = await adminUserService.suspendUser(getIdParam(req), getAuthUser(req).id);
  sendSuccess(res, { user });
};

export const reactivateUser: RequestHandler = async (req, res) => {
  const user = await adminUserService.reactivateUser(getIdParam(req));
  sendSuccess(res, { user });
};
