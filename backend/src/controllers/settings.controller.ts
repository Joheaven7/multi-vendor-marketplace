import type { RequestHandler } from "express";
import { getSettings, updateSettings } from "../services/settings.service";
import { sendSuccess } from "../utils/response";

export const get: RequestHandler = async (_req, res) => {
  sendSuccess(res, { settings: await getSettings() });
};

export const update: RequestHandler = async (req, res) => {
  sendSuccess(res, { settings: await updateSettings(req.body) });
};