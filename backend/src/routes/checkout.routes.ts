import { Router } from "express";
import * as checkoutController from "../controllers/checkout.controller";
import { authenticate, authorize } from "../middleware/auth.middleware";
import { checkoutLimiter } from "../middleware/rateLimit.middleware";
import { validate } from "../middleware/validate.middleware";
import { checkoutQuerySchema, checkoutSchema } from "../validators/checkout.validator";

const router = Router();

// Customers and sellers can shop. Admin accounts cannot.
router.use(authenticate, authorize("CUSTOMER", "SELLER"));

router.get("/quote", validate({ query: checkoutQuerySchema }), checkoutController.quote);
router.post("/", checkoutLimiter, validate({ body: checkoutSchema }), checkoutController.pay);

export default router;