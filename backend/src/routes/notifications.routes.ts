import { Router } from "express";
import * as notificationController from "../controllers/notification.controller";
import { authenticate } from "../middleware/auth.middleware";
import { validate } from "../middleware/validate.middleware";
import { idParamsSchema } from "../validators/common.validator";
import { notificationListQuerySchema } from "../validators/notification.validator";

const router = Router();

// Every signed-in person has an inbox, whatever their role. It only ever shows their own.
router.use(authenticate);

router.get("/", validate({ query: notificationListQuerySchema }), notificationController.list);
router.get("/unread-count", notificationController.unreadCount);
router.post("/read-all", notificationController.readAll);
router.patch("/:id/read", validate({ params: idParamsSchema }), notificationController.read);

export default router;