import { Router } from "express";
import * as reviewController from "../controllers/review.controller";
import { authenticate, authorize } from "../middleware/auth.middleware";
import { validate } from "../middleware/validate.middleware";
import { idParamsSchema } from "../validators/common.validator";
import { reviewInputSchema } from "../validators/review.validator";

const router = Router();

// Editing and deleting your own review. Someone else's review is "not found".
router.use(authenticate, authorize("CUSTOMER", "SELLER"));

router.put("/:id", validate({ params: idParamsSchema, body: reviewInputSchema }), reviewController.update);
router.delete("/:id", validate({ params: idParamsSchema }), reviewController.remove);

export default router;