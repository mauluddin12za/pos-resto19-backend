import PaymentLog from "./paymentLogs.model.js";
import Order from "../orders/orders.model.js";
import { findStoreOrder } from "../orders/orderInventory.js";

async function findLog(storeId, paymentLogId) {
   const log = await PaymentLog.findOne({ where: { storeId, paymentLogId } });
   if (!log) throw Object.assign(new Error("Payment log not found"), { status: 404 });
   return log;
}

export const getPaymentLogs = async (req, res) => {
   const data = await PaymentLog.findAll({
      where: { storeId: req.storeId },
      include: [{ model: Order, where: { storeId: req.storeId } }],
      order: [["paymentLogId", "DESC"]],
   });
   res.json({ data });
};

export const getPaymentLogById = async (req, res) => {
   res.json({ data: await findLog(req.storeId, req.params.paymentLogId) });
};

export const createPaymentLog = async (req, res) => {
   const data = await PaymentLog.sequelize.transaction(async (transaction) => {
      await findStoreOrder(req.storeId, req.body.orderId, { transaction, lock: transaction.LOCK.UPDATE });
      return PaymentLog.create({ ...req.body, storeId: req.storeId }, { transaction });
   });
   res.status(201).json({ data });
};

export const updatePaymentLog = async (req, res) => {
   const log = await findLog(req.storeId, req.params.paymentLogId);
   res.json({ data: await log.update(req.body) });
};

export const deletePaymentLog = async (req, res) => {
   const log = await findLog(req.storeId, req.params.paymentLogId);
   await log.destroy();
   res.status(204).end();
};
