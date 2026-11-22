import OrderDetail from "./orderDetails.model.js";
import Menu from "../menus/menus.model.js";
import Order from "../orders/orders.model.js";
import { buildQueryOptions } from "../../utils/queryBuilder.js";
import { findStoreOrder, updateInventory } from "../orders/orderInventory.js";

// GET ALL ORDER DETAILS
export const getOrderDetails = async (storeId, query = {}) => {

   const queryOptions = buildQueryOptions(query, {
      allowedFields: ["quantity", "price", "subtotal", "createdAt"],
      allowedSort: ["createdAt", "quantity", "price", "subtotal"],
   });

   const { count, rows } = await OrderDetail.findAndCountAll({
      ...queryOptions,
      where: { ...queryOptions.where, storeId },
      distinct: true,
      include: [
         { model: Order, where: { storeId }, required: false },
         { model: Menu, where: { storeId }, required: false },
      ],
   });

   const totalItems = count || 0;
   const totalPages = Math.ceil(totalItems / queryOptions.limit);

   const result = {
      data: rows,
      pagination: {
         ...queryOptions.pagination,
         totalItems,
         totalPages,
         hasNextPage: queryOptions.pagination.currentPage < totalPages,
      },
   };

   return result;
};

// GET BY ID
export async function getOrderDetailById(storeId, id) {
   return findDetail(storeId, id, {
      include: [
         { model: Order, where: { storeId }, required: false },
         { model: Menu, where: { storeId }, required: false },
      ],
   });
}

async function findDetail(storeId, orderDetailId, options = {}) {
   const detail = await OrderDetail.findOne({ ...options, where: { storeId, orderDetailId } });
   if (!detail) {
      throw Object.assign(new Error("Order detail not found"), { status: 404 });
   }
   return detail;
}

async function refreshOrderTotal(order, transaction) {
   const details = await OrderDetail.findAll({
      where: { storeId: order.storeId, orderId: order.orderId },
      attributes: ["subtotal"],
      transaction,
      lock: transaction.LOCK.UPDATE,
   });
   await order.update({
      total: details.reduce((total, detail) => total + detail.subtotal, 0),
   }, { transaction });
}

export const createOrderDetail = (storeId, { orderId, ...data }) =>
   OrderDetail.sequelize.transaction(async (transaction) => {
      const order = await findStoreOrder(storeId, orderId, { transaction, lock: transaction.LOCK.UPDATE });
      const [item] = await updateInventory(storeId, [data], [], transaction);
      const detail = await OrderDetail.create({ ...item, orderId }, { transaction });
      await refreshOrderTotal(order, transaction);
      return detail;
   });

export const updateOrderDetail = (storeId, id, data) =>
   OrderDetail.sequelize.transaction(async (transaction) => {
      const { orderId } = await findDetail(storeId, id, { transaction });
      const order = await findStoreOrder(storeId, orderId, { transaction, lock: transaction.LOCK.UPDATE });
      const detail = await findDetail(storeId, id, { transaction, lock: transaction.LOCK.UPDATE });
      const [item] = await updateInventory(storeId, [{
         menuId: data.menuId ?? detail.menuId,
         orderDetailId: detail.orderDetailId,
         quantity: data.quantity ?? detail.quantity,
         price: data.price,
         notes: data.notes === undefined ? detail.notes : data.notes,
      }], [detail], transaction);
      await detail.update(item, { transaction });
      await refreshOrderTotal(order, transaction);
      return detail;
   });

export const deleteOrderDetail = (storeId, id) =>
   OrderDetail.sequelize.transaction(async (transaction) => {
      const { orderId } = await findDetail(storeId, id, { transaction });
      const order = await findStoreOrder(storeId, orderId, { transaction, lock: transaction.LOCK.UPDATE });
      const detail = await findDetail(storeId, id, { transaction, lock: transaction.LOCK.UPDATE });
      await updateInventory(storeId, [], [detail], transaction);
      await detail.destroy({ transaction });
      await refreshOrderTotal(order, transaction);
      return detail;
   });

export const deleteOrderDetailsByOrderId = (storeId, orderId) =>
   OrderDetail.sequelize.transaction(async (transaction) => {
      const order = await findStoreOrder(storeId, orderId, { transaction, lock: transaction.LOCK.UPDATE });
      const where = { storeId, orderId };
      const details = await OrderDetail.findAll({ where, transaction });
      if (!details.length) {
         throw Object.assign(new Error("Order details not found"), { status: 404 });
      }
      await updateInventory(storeId, [], details, transaction);
      await OrderDetail.destroy({ where, transaction });
      await order.update({ total: 0 }, { transaction });
      return true;
   });
