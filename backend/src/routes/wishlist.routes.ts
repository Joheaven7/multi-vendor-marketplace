import { Router } from "express";
import * as wishlistController from "../controllers/wishlist.controller";
import { authenticate, authorize } from "../middleware/auth.middleware";
import { validate } from "../middleware/validate.middleware";
import { idParamsSchema } from "../validators/common.validator";
import { wishlistListQuerySchema } from "../validators/wishlist.validator";

const router = Router();

// Customers and sellers can shop and save products. Admin accounts cannot.
router.use(authenticate, authorize("CUSTOMER", "SELLER"));

router.get("/", validate({ query: wishlistListQuerySchema }), wishlistController.list);
router.get("/ids", wishlistController.ids);
router.put("/:id", validate({ params: idParamsSchema }), wishlistController.add);
router.delete("/:id", validate({ params: idParamsSchema }), wishlistController.remove);

export default router;