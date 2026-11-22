import Users from "./users.model.js";
import Order from "../orders/orders.model.js";
import bcrypt from "bcrypt";
import { Op } from "sequelize";
import { buildQueryOptions } from "../../utils/queryBuilder.js";
import messages from "../../utils/messages.js";
import { DEFAULT_STORE_ID, StoreMembership } from "../stores/stores.model.js";
import { setUserStores } from "../stores/stores.service.js";
import dotenv from "dotenv";
dotenv.config();

// SAFE ATTRIBUTES (DRY)
const safeAttributes = ["userId", "name", "username", "role", "createdAt"];

// GET ALL USERS (WITH SEARCH + PAGINATION)
export const getAllUsers = async (query = {}) => {
  const queryOptions = buildQueryOptions(query, {
    allowedFields: ["name", "username", "role", "createdAt"],
    allowedSort: ["name", "username", "role", "createdAt"],
  });

  const keyword = query.searchQuery?.trim().slice(0, 50);
  delete query.searchQuery;

  let searchCondition = null;

  if (keyword) {
    searchCondition = {
      [Op.or]: [
        { name: { [Op.like]: `%${keyword}%` } },
        { username: { [Op.like]: `%${keyword}%` } },
      ],
    };
  }

  const where = {
    [Op.and]: [
      queryOptions.where,
      ...(searchCondition ? [searchCondition] : []),
    ],
  };

  const { count, rows } = await Users.findAndCountAll({
    ...queryOptions,
    where,
    attributes: safeAttributes,
    order: [["createdAt", "DESC"]],
  });

  const totalItems = count || 0;
  const totalPages = Math.ceil(totalItems / queryOptions.limit);
  const memberships = await StoreMembership.findAll({
    where: { userId: rows.map(({ userId }) => userId) },
    order: [["storeId", "ASC"]],
  });
  const byUser = new Map(rows.map(({ userId }) => [userId, []]));
  for (const { storeId, userId } of memberships) byUser.get(userId).push(storeId);

  return {
    data: rows.map((user) => ({ ...user.get({ plain: true }), storeIds: byUser.get(user.userId) })),
    pagination: {
      ...queryOptions.pagination,
      totalItems,
      totalPages,
      hasNextPage: queryOptions.pagination.currentPage < totalPages,
    },
  };
};

// GET BY ID
export const getUserById = async (userId, requester) => {
  const user = await Users.findByPk(userId, {
    attributes: safeAttributes,
  });

  if (!user) {
    const error = new Error("User not found");
    error.status = 404;
    throw error;
  }

  if (requester.role === "superadmin" || requester.userId === user.userId) {
    const memberships = await StoreMembership.findAll({
      where: { userId },
      order: [["storeId", "ASC"]],
    });
    return { ...user.get({ plain: true }), storeIds: memberships.map(({ storeId }) => storeId) };
  }
  return user;
};

// CREATE USER
export const createUser = async (payload) => {
  const { name, username, password, role, storeIds = [DEFAULT_STORE_ID] } = payload;

  const existingUser = await Users.findOne({
    where: { username },
  });

  if (existingUser) {
    const error = new Error(messages.username_exists);
    error.status = 409;
    throw error;
  }

  const hashedPassword = await bcrypt.hash(password, 10);

  const user = await Users.sequelize.transaction(async (transaction) => {
    const created = await Users.create({
      name: name.trim(),
      username: username.trim(),
      password: hashedPassword,
      role,
    }, { transaction });
    await setUserStores(created.userId, storeIds, transaction);
    return created;
  });

  return {
    userId: user.userId,
    name: user.name,
    username: user.username,
    role: user.role,
    storeIds,
  };
};

// UPDATE USER (TRANSACTION SAFE)
export const updateUser = async (userId, payload) => {
  const t = await Users.sequelize.transaction();

  try {
    const user = await Users.findByPk(userId, {
      transaction: t,
      lock: t.LOCK.UPDATE,
    });

    if (!user) {
      const error = new Error(messages.x_not_found.replace("%{name}", "User"));
      error.status = 404;
      throw error;
    }

    if (payload.username && payload.username !== user.username) {
      const duplicate = await Users.findOne({
        where: { username: payload.username },
        transaction: t,
      });

      if (duplicate) {
        const error = new Error(messages.username_exists);
        error.status = 409;
        throw error;
      }
    }

    if (payload.password) {
      user.password = await bcrypt.hash(payload.password, 10);
    }

    user.name = payload.name ?? user.name;
    user.username = payload.username ?? user.username;
    user.role = payload.role ?? user.role;

    await user.save({ transaction: t });
    if (payload.storeIds !== undefined) {
      await setUserStores(user.userId, payload.storeIds, t);
    }
    const memberships = await StoreMembership.findAll({
      where: { userId },
      order: [["storeId", "ASC"]],
      transaction: t,
    });

    await t.commit();

    return {
      userId: user.userId,
      name: user.name,
      username: user.username,
      role: user.role,
      storeIds: memberships.map(({ storeId }) => storeId),
    };
  } catch (err) {
    await t.rollback();
    throw err;
  }
};

// DELETE USER (SAFE CHECK)
export const deleteUser = async (userId) => {
  const t = await Users.sequelize.transaction();

  try {
    const user = await Users.findByPk(userId, {
      transaction: t,
      lock: t.LOCK.UPDATE,
    });

    if (!user) {
      const error = new Error(messages.x_not_found.replace("%{name}", "User"));
      error.status = 404;
      throw error;
    }

    // prevent deleting users with orders
    const hasOrders = await Order.findOne({
      where: { userId },
      transaction: t,
    });

    if (hasOrders) {
      const error = new Error(
        process.env.APP_LANG === "en"
          ? "Cannot delete user with existing orders."
          : "Tidak dapat menghapus pengguna dengan pesanan yang sudah ada.",
      );
      error.status = 400;
      throw error;
    }

    await user.destroy({ transaction: t });

    await t.commit();

    return true;
  } catch (err) {
    await t.rollback();
    throw err;
  }
};
