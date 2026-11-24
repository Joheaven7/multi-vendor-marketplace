import type { RequestHandler } from "express";
import { getAuthUser } from "../middleware/auth.middleware";
import * as notificationService from "../services/notification.service";
import { getIdParam } from "../utils/params";
import { sendSuccess } from "../utils/response";

export const list: RequestHandler = async (req, res) => {
  sendSuccess(res, await notificationService.listNotifications(getAuthUser(req).id, res.locals.query));
};

export const unreadCount: RequestHandler = async (req, res) => {
  sendSuccess(res, { unreadCount: await notificationService.getUnreadCount(getAuthUser(req).id) });
};

export const read: RequestHandler = async (req, res) => {
  await notificationService.markRead(getAuthUser(req).id, getIdParam(req));
  sendSuccess(res, { message: "Marked as read" });
};

export const readAll: RequestHandler = async (req, res) => {
  sendSuccess(res, { updated: await notificationService.markAllRead(getAuthUser(req).id) });
};