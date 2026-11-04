import { Router } from "express";
import * as addressController from "../controllers/address.controller";
import { authenticate, authorize } from "../middleware/auth.middleware";
import { validate } from "../middleware/validate.middleware";
import { addressSchema } from "../validators/address.validator";
import { idParamsSchema } from "../validators/common.validator";

const router = Router();

router.use(authenticate, authorize("CUSTOMER", "SELLER"));

router.get("/", addressController.list);
router.post("/", validate({ body: addressSchema }), addressController.create);
router.put("/:id", validate({ params: idParamsSchema, body: addressSchema }), addressController.update);
router.patch("/:id/default", validate({ params: idParamsSchema }), addressController.setDefault);
router.delete("/:id", validate({ params: idParamsSchema }), addressController.remove);

export default router;