import { Router } from "express";
import * as controller from "../controllers/admin-operations.controller";
import * as reviewController from "../controllers/review.controller";
import { authenticate, authorize } from "../middleware/auth.middleware";
import { validate } from "../middleware/validate.middleware";
import { adminOrderListQuerySchema, adminStatusSchema } from "../validators/admin-order.validator";
import { idParamsSchema } from "../validators/common.validator";
import { adminReviewQuerySchema, visibilitySchema } from "../validators/review.validator";
import { dashboardQuerySchema } from "../validators/stats.validator";
import * as commissionController from "../controllers/admin-commissions.controller";
import { adminCommissionQuerySchema } from "../validators/finance.validator";

const router = Router();

router.use(authenticate, authorize("ADMIN"));

router.get("/dashboard", validate({ query: dashboardQuerySchema }), controller.dashboard);

router.get("/orders", validate({ query: adminOrderListQuerySchema }), controller.listOrders);
router.get("/orders/:id", validate({ params: idParamsSchema }), controller.getOrder);
router.patch(
  "/seller-orders/:id/status",
  validate({ params: idParamsSchema, body: adminStatusSchema }),
  controller.updateStatus,
);

// Review moderation.
router.get("/reviews", validate({ query: adminReviewQuerySchema }), reviewController.adminList);
router.patch(
  "/reviews/:id/visibility",
  validate({ params: idParamsSchema, body: visibilitySchema }),
  reviewController.adminVisibility,
);

// Every commission record, with totals.
router.get("/commissions", validate({ query: adminCommissionQuerySchema }), commissionController.list);

export default router;