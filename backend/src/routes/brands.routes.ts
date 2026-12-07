import { Router } from "express";
import * as brandController from "../controllers/brand.controller";
import { cachePublic } from "../middleware/cache.middleware";

const router = Router();

router.get("/", cachePublic(), brandController.listPublic);

export default router;