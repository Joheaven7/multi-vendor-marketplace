import { Router } from "express";
import * as orderController from "../controllers/order.controller";
import { authenticate, authorize } from "../middleware/auth.middleware";
import { validate } from "../middleware/validate.middleware";
import { idParamsSchema } from "../validators/common.validator";
import { cancelOrderSchema } from "../validators/order.validator";

const router = Router();

// Cancelling is for the person who PLACED the order. Customers and sellers can shop; admin accounts cannot.
router.use(authenticate, authorize("CUSTOMER", "SELLER"));

router.post("/:id/cancel", validate({ params: idParamsSchema, body: cancelOrderSchema }), orderController.cancel);

export default router;