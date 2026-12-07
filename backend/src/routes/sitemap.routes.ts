import { Router } from "express";
import { cachePublic } from "../middleware/cache.middleware";
import { getSitemapData } from "../services/sitemap.service";
import { sendSuccess } from "../utils/response";

const router = Router();

router.get("/", cachePublic(300, 600), async (_req, res) => {
  sendSuccess(res, await getSitemapData());
});

export default router;
