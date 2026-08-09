import Expense from "./expenses.model.js";
import { Op } from "sequelize";
import { buildQueryOptions } from "../../utils/queryBuilder.js";
import messages from "../../utils/messages.js";
import { DateTime } from "luxon";

// GET EXPENSES
export const getExpenses = async (query = {}) => {
  // --- SEARCH ---
  const keyword = query.searchQuery?.trim().slice(0, 50);
  delete query.searchQuery;

  let searchCondition = null;

  if (keyword) {
    searchCondition = {
      [Op.or]: [
        {
          expenseName: {
            [Op.like]: `%${keyword}%`,
          },
        },
        {
          category: {
            [Op.like]: `%${keyword}%`,
          },
        },
        {
          paymentMethod: {
            [Op.like]: `%${keyword}%`,
          },
        },
        {
          description: {
            [Op.like]: `%${keyword}%`,
          },
        },
      ],
    };
  }

  // --- DEFAULT SORT ---
  if (!query.sort) query.sort = "-createdAt";

  // --- QUERY OPTIONS ---
  const queryOptions = buildQueryOptions(query, {
    allowedFields: [
      "expenseName",
      "category",
      "amount",
      "paymentMethod",
      "description",
      "createdAt",
    ],
    allowedSort: [
      "expenseName",
      "category",
      "amount",
      "paymentMethod",
      "createdAt",
    ],
  });

  // --- WHERE ---
  const where = {
    [Op.and]: [
      queryOptions.where,
      ...(searchCondition ? [searchCondition] : []),
    ],
  };

  // --- DATE FILTER ---
  const now = DateTime.now().setZone("Asia/Jakarta");

  // --- DATE RANGE FILTER ---
  if (query.dateRange) {
    let start;
    let end;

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

  // --- CUSTOM DATE FILTER ---
  if (query.fromDate || query.toDate) {
    where.createdAt = where.createdAt || {};

    if (query.fromDate) {
      where.createdAt[Op.gte] = DateTime.fromISO(query.fromDate)
        .setZone("Asia/Jakarta")
        .startOf("day")
        .toUTC()
        .toJSDate();
    }

    if (query.toDate) {
      where.createdAt[Op.lt] = DateTime.fromISO(query.toDate)
        .setZone("Asia/Jakarta")
        .plus({ days: 1 })
        .startOf("day")
        .toUTC()
        .toJSDate();
    }
  }

  // --- QUERY ---
  const { count, rows } = await Expense.findAndCountAll({
    ...queryOptions,
    where,
    distinct: true,
    subQuery: false,
  });

  // --- PAGINATION ---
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
export const getExpenseById = async (id) => {
  const expense = await Expense.findByPk(id);

  if (!expense) {
    const error = new Error(messages.x_not_found.replace("%{name}", "Expense"));
    error.status = 404;
    throw error;
  }

  return expense;
};

// CREATE
export const createExpense = async (data) => {
  const t = await Expense.sequelize.transaction();

  try {
    const expense = await Expense.create(data, {
      transaction: t,
    });

    await t.commit();

    return expense;
  } catch (err) {
    await t.rollback();
    throw err;
  }
};

// UPDATE
export const updateExpense = async (expenseId, data) => {
  const t = await Expense.sequelize.transaction();

  try {
    const expense = await Expense.findByPk(expenseId, {
      transaction: t,
      lock: t.LOCK.UPDATE,
    });

    if (!expense) {
      const error = new Error(
        messages.x_not_found.replace("%{name}", "Expense"),
      );
      error.status = 404;
      throw error;
    }

    await expense.update(data, {
      transaction: t,
    });

    await t.commit();

    return expense;
  } catch (err) {
    await t.rollback();
    throw err;
  }
};

// DELETE
export const deleteExpense = async (expenseId) => {
  const t = await Expense.sequelize.transaction();

  try {
    const expense = await Expense.findByPk(expenseId, {
      transaction: t,
      lock: t.LOCK.UPDATE,
    });

    if (!expense) {
      const error = new Error(
        messages.x_not_found.replace("%{name}", "Expense"),
      );
      error.status = 404;
      throw error;
    }

    await expense.destroy({
      transaction: t,
    });

    await t.commit();

    return expense;
  } catch (err) {
    await t.rollback();
    throw err;
  }
};
