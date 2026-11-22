import Joi from "joi";

const amounts = {
    amountPaid: Joi.number().integer().min(0),
    changeReturned: Joi.number().integer().min(0),
};
export const createPaymentLogSchema = Joi.object({
    orderId: Joi.number().integer().positive().required(),
    amountPaid: amounts.amountPaid.required(),
    changeReturned: amounts.changeReturned.required(),
});
export const updatePaymentLogSchema = Joi.object(amounts).min(1);
