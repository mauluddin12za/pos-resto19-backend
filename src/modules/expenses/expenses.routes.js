import express from "express";
import * as controller from "./expenses.controller.js";
import { authorizeRoles } from "../../common/middlewares/authorizeRole.js";
import { verifyToken } from "../../common/middlewares/verifyToken.js";
import { requireStore } from "../../common/middlewares/requireStore.js";
import { validate } from "../../common/middlewares/validation.js";
import { createExpenseSchema, updateExpenseSchema } from "./expenses.schema.js";

const router = express.Router();

// GET all expenses
router.get("/", verifyToken, requireStore, controller.getExpenses);

// GET expense by ID
router.get("/:expenseId", verifyToken, requireStore, controller.getExpenseById);

// CREATE expense
router.post(
  "/",
  verifyToken,
  requireStore,
  validate(createExpenseSchema),
  controller.createExpense,
);

// UPDATE expense (superadmin only)
router.patch(
  "/:expenseId",
  verifyToken,
  requireStore,
  authorizeRoles("superadmin"),
  validate(updateExpenseSchema),
  controller.updateExpense,
);

// DELETE expense (superadmin only)
router.delete(
  "/:expenseId",
  verifyToken,
  requireStore,
  authorizeRoles("superadmin"),
  controller.deleteExpense,
);

export default router;
