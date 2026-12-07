import { Router } from "express";
import * as publicCatalog from "../controllers/public-catalog.controller";
import { cachePublic } from "../middleware/cache.middleware";

const router = Router();

router.get("/", cachePublic(), publicCatalog.getHome);

export default router;