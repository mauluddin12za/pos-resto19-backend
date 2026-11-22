import Order from "./orders.model.js";
import User from "../users/users.model.js";
import OrderDetail from "../order-details/orderDetails.model.js";
import Menu from "../menus/menus.model.js";
import Category from "../categories/categories.model.js";

import { Op } from "sequelize";
import { DateTime } from "luxon";
import { buildQueryOptions } from "../../utils/queryBuilder.js";
import { requireStoreUser } from "../stores/stores.service.js";
import { findStoreOrder, updateInventory } from "./orderInventory.js";

// GET ORDERS
export const getOrders = async (storeId, query = {}) => {
  // --- SAFE SEARCH ---
  const keyword = query.searchQuery?.trim().slice(0, 50);
  delete query.searchQuery;

  let searchCondition = null;

  if (keyword) {
    searchCondition = {
      [Op.or]: [
        { paymentMethod: { [Op.like]: `%${keyword}%` } },
        { "$user.name$": { [Op.like]: `%${keyword}%` } },
      ],
    };
  }

  // --- DEFAULT SORT ---
  if (!query.sort) query.sort = "-createdAt";

  const queryOptions = buildQueryOptions(query, {
    allowedFields: ["total", "paymentMethod", "paymentStatus", "createdAt"],
    allowedSort: ["createdAt", "total", "paymentMethod", "paymentStatus"],
    maxPageSize: 10,
  });

  const where = {
    storeId,
    [Op.and]: [
      queryOptions.where,
      ...(searchCondition ? [searchCondition] : []),
    ],
  };

  // --- RELATION FILTERS ---
  if (query.userId) {
    where["$user.userId$"] = Number(query.userId);
  }

  if (query.username) {
    where["$user.name$"] = {
      [Op.like]: `%${query.username}%`,
    };
  }

  // --- DATE FILTER ---
  const now = DateTime.now().setZone("Asia/Jakarta");

  if (query.dateRange) {
    let start, end;

    switch (query.dateRange) {
      case "today":
        start = now.startOf("day");
        end = now.endOf("day");
        break;
      case "thisWeek":
        start = now.startOf("week");
        end = now.endOf("week");
        break;
      case "thisMonth":
        start = now.startOf("month");
        end = now.endOf("month");
        break;
      case "thisYear":
        start = now.startOf("year");
        end = now.endOf("year");
        break;
    }

    if (start && end) {
      where.createdAt = {
        [Op.between]: [start.toUTC().toJSDate(), end.toUTC().toJSDate()],
      };
    }
  }

  if (query.fromDate || query.toDate) {
    where.createdAt = where.createdAt || {};

    if (query.fromDate) {
      where.createdAt[Op.gte] = DateTime.fromISO(query.fromDate)
        .startOf("day")
        .toUTC()
        .toJSDate();
    }

    if (query.toDate) {
      where.createdAt[Op.lt] = DateTime.fromISO(query.toDate)
        .plus({ days: 1 })
        .startOf("day")
        .toUTC()
        .toJSDate();
    }
  }

  // --- QUERY ---
  const { count, rows } = await Order.findAndCountAll({
    ...queryOptions,
    where,
    distinct: true,
    include: [
      {
        model: User,
        as: "user",
        attributes: ["userId", "name"],
        required: false,
      },
      {
        model: OrderDetail,
        where: { storeId },
        separate: true,
        include: [{
          model: Menu,
          where: { storeId },
          required: false,
          include: [{ model: Category, where: { storeId }, required: false }],
        }],
        required: false,
      },
    ],
    subQuery: false,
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
export const getOrderById = (storeId, id) => findStoreOrder(storeId, id, {
  include: [
    { model: User, attributes: ["userId", "name"] },
    {
      model: OrderDetail,
      where: { storeId },
      required: false,
      include: [{ model: Menu, where: { storeId }, required: false }],
    },
  ],
});

export const createOrder = (storeId, { items, ...data }) =>
  Order.sequelize.transaction(async (transaction) => {
    await requireStoreUser(data.userId, storeId, transaction);
    const details = await updateInventory(storeId, items, [], transaction);
    const order = await Order.create({
      ...data,
      storeId,
      total: details.reduce((total, detail) => total + detail.subtotal, 0),
    }, { transaction });
    await OrderDetail.bulkCreate(
      details.map((detail) => ({ ...detail, orderId: order.orderId })),
      { transaction },
    );
    return order;
  });

export const updateOrder = (storeId, id, { items, ...data }) =>
  Order.sequelize.transaction(async (transaction) => {
    const order = await findStoreOrder(storeId, id, { transaction, lock: transaction.LOCK.UPDATE });
    if (items) {
      const previous = await OrderDetail.findAll({ where: { storeId, orderId: id }, transaction });
      const details = await updateInventory(storeId, items, previous, transaction);
      await OrderDetail.destroy({ where: { storeId, orderId: id }, transaction });
      await OrderDetail.bulkCreate(details.map((detail) => ({ ...detail, orderId: id })), { transaction });
      data.total = details.reduce((total, detail) => total + detail.subtotal, 0);
    }
    return order.update(data, { transaction });
  });

export const payment = (storeId, id, data) => updateOrder(storeId, id, data);

export const deleteOrder = (storeId, id) =>
  Order.sequelize.transaction(async (transaction) => {
    const order = await findStoreOrder(storeId, id, { transaction, lock: transaction.LOCK.UPDATE });
    const details = await OrderDetail.findAll({ where: { storeId, orderId: id }, transaction });
    await updateInventory(storeId, [], details, transaction);
    return order.destroy({ transaction });
  });
