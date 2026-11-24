import { Router } from "express";
import * as controller from "../controllers/admin-operations.controller";
import { authenticate, authorize } from "../middleware/auth.middleware";
import { validate } from "../middleware/validate.middleware";
import { adminOrderListQuerySchema, adminStatusSchema } from "../validators/admin-order.validator";
import { idParamsSchema } from "../validators/common.validator";
import { dashboardQuerySchema } from "../validators/stats.validator";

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

export default router;