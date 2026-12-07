import { Router } from "express";
import * as inventoryController from "../controllers/inventory.controller";
import * as reviewController from "../controllers/review.controller";
import * as sellerDashboardController from "../controllers/seller-dashboard.controller";
import * as sellerAnalyticsController from "../controllers/seller-analytics.controller";
import * as sellerProfileController from "../controllers/seller-profile.controller";
import * as sellerOrderController from "../controllers/seller-order.controller";
import * as productController from "../controllers/seller-product.controller";
import { authenticate, authorize } from "../middleware/auth.middleware";
import { requireActiveSeller } from "../middleware/seller.middleware";
import { validate } from "../middleware/validate.middleware";
import { idParamsSchema } from "../validators/common.validator";
import { sellerOrderListQuerySchema, sellerStatusSchema } from "../validators/order.validator";
import {
  inventoryQuerySchema,
  productSchema,
  sellerProductListQuerySchema,
  stockSchema,
  variantParamsSchema,
} from "../validators/product.validator";
import { replySchema, sellerReviewQuerySchema } from "../validators/review.validator";
import { dashboardQuerySchema, earningsQuerySchema } from "../validators/stats.validator";
import { sellerSettingsSchema, storeProfileSchema } from "../validators/finance.validator";

const router = Router();

// Everything under /api/seller needs a signed-in seller whose store is ACTIVE.
router.use(authenticate, authorize("SELLER"), requireActiveSeller);

// The seller's numbers (always their own).
router.get("/dashboard", validate({ query: dashboardQuerySchema }), sellerDashboardController.dashboard);
router.get("/earnings", validate({ query: earningsQuerySchema }), sellerDashboardController.earnings);

router.get(
  "/products",
  validate({ query: sellerProductListQuerySchema }),
  productController.list,
);
router.post("/products", validate({ body: productSchema }), productController.create);
router.get("/products/:id", validate({ params: idParamsSchema }), productController.get);
router.put(
  "/products/:id",
  validate({ params: idParamsSchema, body: productSchema }),
  productController.update,
);
router.delete("/products/:id", validate({ params: idParamsSchema }), productController.remove);
router.post("/products/:id/submit", validate({ params: idParamsSchema }), productController.submit);
router.post(
  "/products/:id/withdraw",
  validate({ params: idParamsSchema }),
  productController.withdraw,
);

router.get("/inventory", validate({ query: inventoryQuerySchema }), inventoryController.list);
router.patch(
  "/inventory/:variantId",
  validate({ params: variantParamsSchema, body: stockSchema }),
  inventoryController.setStock,
);

// The orders this seller has RECEIVED (their own seller orders only).
router.get("/orders", validate({ query: sellerOrderListQuerySchema }), sellerOrderController.list);
router.get("/orders/:id", validate({ params: idParamsSchema }), sellerOrderController.get);
router.patch(
  "/orders/:id/status",
  validate({ params: idParamsSchema, body: sellerStatusSchema }),
  sellerOrderController.updateStatus,
);

// The reviews of this seller's products, and their replies.
router.get("/reviews", validate({ query: sellerReviewQuerySchema }), reviewController.sellerList);
router.put(
  "/reviews/:id/reply",
  validate({ params: idParamsSchema, body: replySchema }),
  reviewController.sellerReply,
);

// The public store profile (name and description; the link stays the same).
router.get("/store", sellerProfileController.getStore);
router.put("/store", validate({ body: storeProfileSchema }), sellerProfileController.updateStore);

// Private business and contact details.
router.get("/settings", sellerProfileController.getSettings);
router.put("/settings", validate({ body: sellerSettingsSchema }), sellerProfileController.updateSettings);

// Sales over a period, and each product's performance.
router.get("/analytics", validate({ query: dashboardQuerySchema }), sellerAnalyticsController.analytics);

export default router;