import Joi from "joi";
export const createExpenseSchema = Joi.object({
  expenseName: Joi.string().min(2).max(150).required(),
  category: Joi.string().min(2).max(100).required(),
  paymentMethod: Joi.string().min(2).max(50).required(),
  amount: Joi.number().integer().min(0).required(),
  expenseDate: Joi.date().iso().required(),
  description: Joi.string().allow("", null),
});
export const updateExpenseSchema = Joi.object({
  expenseName: Joi.string().min(2).max(150),
  category: Joi.string().min(2).max(100),
  paymentMethod: Joi.string().min(2).max(50),
  amount: Joi.number().integer().min(0),
  expenseDate: Joi.date().iso(),
  description: Joi.string().allow("", null),
});
