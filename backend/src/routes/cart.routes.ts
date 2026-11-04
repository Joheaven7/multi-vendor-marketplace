import { Router } from "express";
import * as cartController from "../controllers/cart.controller";
import { authenticate, authorize } from "../middleware/auth.middleware";
import { validate } from "../middleware/validate.middleware";
import { addToCartSchema, updateCartItemSchema } from "../validators/cart.validator";
import { variantParamsSchema } from "../validators/product.validator";

const router = Router();

// Customers and sellers can shop. Admin accounts cannot.
router.use(authenticate, authorize("CUSTOMER", "SELLER"));

router.get("/", cartController.get);
router.delete("/", cartController.clear);
router.post("/items", validate({ body: addToCartSchema }), cartController.addItem);
router.patch(
  "/items/:variantId",
  validate({ params: variantParamsSchema, body: updateCartItemSchema }),
  cartController.updateItem,
);
router.delete("/items/:variantId", validate({ params: variantParamsSchema }), cartController.removeItem);
router.post("/acknowledge-prices", cartController.acknowledgePrices);

export default router;