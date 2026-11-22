import express from "express";
import * as controller from "./paymentLogs.controller.js";
import { verifyToken } from "../../common/middlewares/verifyToken.js";
import { requireStore } from "../../common/middlewares/requireStore.js";
import { validate } from "../../common/middlewares/validation.js";
import { createPaymentLogSchema, updatePaymentLogSchema } from "./paymentLogs.schema.js";


const router = express.Router();

router.use(verifyToken, requireStore);
router.get("/", controller.getPaymentLogs);
router.get("/:paymentLogId", controller.getPaymentLogById);
router.post("/", validate(createPaymentLogSchema), controller.createPaymentLog);
router.patch("/:paymentLogId", validate(updatePaymentLogSchema), controller.updatePaymentLog);
router.delete("/:paymentLogId", controller.deletePaymentLog);

export default router;
