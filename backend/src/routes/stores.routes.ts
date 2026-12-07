import { Router } from "express";
import * as publicCatalog from "../controllers/public-catalog.controller";
import { cachePublic } from "../middleware/cache.middleware";
import { validate } from "../middleware/validate.middleware";
import { slugParamsSchema } from "../validators/public.validator";

const router = Router();

router.get("/:slug", cachePublic(), validate({ params: slugParamsSchema }), publicCatalog.getStore);

export default router;