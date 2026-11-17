import { Router } from "express";
import * as orderController from "../controllers/order.controller";
import { authenticate, authorize } from "../middleware/auth.middleware";
import { validate } from "../middleware/validate.middleware";
import { idParamsSchema } from "../validators/common.validator";
import { customerOrderListQuerySchema } from "../validators/order.validator";

const router = Router();

// The orders a person has PLACED. Customers and sellers can shop; admin accounts cannot.
router.use(authenticate, authorize("CUSTOMER", "SELLER"));

router.get("/", validate({ query: customerOrderListQuerySchema }), orderController.list);
router.get("/:id", validate({ params: idParamsSchema }), orderController.get);

export default router;