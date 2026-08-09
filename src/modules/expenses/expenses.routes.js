import express from "express";
import * as controller from "./expenses.controller.js";
import { authorizeRoles } from "../../common/middlewares/authorizeRole.js";
import { verifyToken } from "../../common/middlewares/verifyToken.js";
import { validate } from "../../common/middlewares/validation.js";
import { createExpenseSchema, updateExpenseSchema } from "./expenses.schema.js";

const router = express.Router();

// GET all expenses
router.get("/", verifyToken, controller.getExpenses);

// GET expense by ID
router.get("/:expenseId", verifyToken, controller.getExpenseById);

// CREATE expense
router.post(
  "/",
  verifyToken,
  validate(createExpenseSchema),
  controller.createExpense,
);

// UPDATE expense (superadmin only)
router.patch(
  "/:expenseId",
  verifyToken,
  authorizeRoles("superadmin"),
  validate(updateExpenseSchema),
  controller.updateExpense,
);

// DELETE expense (superadmin only)
router.delete(
  "/:expenseId",
  verifyToken,
  authorizeRoles("superadmin"),
  controller.deleteExpense,
);

export default router;
