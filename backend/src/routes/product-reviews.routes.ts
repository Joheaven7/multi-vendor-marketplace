import { Router } from "express";
import * as reviewController from "../controllers/review.controller";
import { authenticate, authorize } from "../middleware/auth.middleware";
import { cachePublic } from "../middleware/cache.middleware";
import { validate } from "../middleware/validate.middleware";
import { idParamsSchema } from "../validators/common.validator";
import { slugParamsSchema } from "../validators/public.validator";
import { productReviewListQuerySchema, reviewInputSchema } from "../validators/review.validator";

const router = Router();

// Mounted at /api/products, next to the public product routes.

// Anyone can read a product's reviews.
router.get(
  "/:slug/reviews",
  cachePublic(),
  validate({ params: slugParamsSchema, query: productReviewListQuerySchema }),
  reviewController.listPublic,
);

// Customers and sellers can shop, so they can review what they received. Admin accounts cannot.
router.get(
  "/:id/reviews/me",
  authenticate,
  authorize("CUSTOMER", "SELLER"),
  validate({ params: idParamsSchema }),
  reviewController.mine,
);
router.post(
  "/:id/reviews",
  authenticate,
  authorize("CUSTOMER", "SELLER"),
  validate({ params: idParamsSchema, body: reviewInputSchema }),
  reviewController.create,
);

export default router;