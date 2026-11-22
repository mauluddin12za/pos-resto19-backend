import * as expenseService from "./expenses.service.js";
import messages from "../../utils/messages.js";

// Get all
export const getExpenses = async (req, res, next) => {
  try {
    const result = await expenseService.getExpenses(req.storeId, req.query);

    res.json({
      code: messages.HTTP_STATUS.OK.code,
      message: messages.HTTP_STATUS.OK.message,
      ...result,
    });
  } catch (err) {
    next(err);
  }
};

// Get by ID
export const getExpenseById = async (req, res, next) => {
  try {
    const data = await expenseService.getExpenseById(req.storeId, req.params.expenseId);

    res.json({
      code: messages.HTTP_STATUS.OK.code,
      message: messages.HTTP_STATUS.OK.message,
      data,
    });
  } catch (err) {
    next(err);
  }
};

// Create
export const createExpense = async (req, res, next) => {
  try {
    const data = await expenseService.createExpense(req.storeId, req.body);

    res.status(201).json({
      code: messages.HTTP_STATUS.CREATED.code,
      message: messages.x_created_successfully.replace("%{name}", "Expense"),
      data,
    });
  } catch (err) {
    next(err);
  }
};

// Update
export const updateExpense = async (req, res, next) => {
  try {
    const data = await expenseService.updateExpense(
      req.storeId,
      req.params.expenseId,
      req.body,
    );

    res.json({
      code: messages.HTTP_STATUS.OK.code,
      message: messages.x_updated_successfully.replace("%{name}", "Expense"),
      data,
    });
  } catch (err) {
    next(err);
  }
};

// Delete
export const deleteExpense = async (req, res, next) => {
  try {
    const data = await expenseService.deleteExpense(req.storeId, req.params.expenseId);

    res.json({
      code: messages.HTTP_STATUS.OK.code,
      message: messages.x_deleted_successfully.replace("%{name}", "Expense"),
      data,
    });
  } catch (err) {
    next(err);
  }
};
