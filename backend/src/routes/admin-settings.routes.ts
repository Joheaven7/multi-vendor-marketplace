import { Router } from "express";
import * as settingsController from "../controllers/settings.controller";
import { authenticate, authorize } from "../middleware/auth.middleware";
import { validate } from "../middleware/validate.middleware";
import { settingsSchema } from "../validators/settings.validator";

const router = Router();

router.use(authenticate, authorize("ADMIN"));

router.get("/", settingsController.get);
router.put("/", validate({ body: settingsSchema }), settingsController.update);

export default router;