import { Router } from "express";
import * as categoryController from "../controllers/category.controller";
import { cachePublic } from "../middleware/cache.middleware";
import { validate } from "../middleware/validate.middleware";
import { slugParamsSchema } from "../validators/public.validator";

const router = Router();

router.get("/", cachePublic(), categoryController.listPublic);
router.get("/:slug", cachePublic(), validate({ params: slugParamsSchema }), categoryController.getPublic);

export default router;