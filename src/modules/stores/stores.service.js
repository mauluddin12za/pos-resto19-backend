import { Op } from "sequelize";
import User from "../users/users.model.js";
import { Store, StoreMembership } from "./stores.model.js";

export async function getUserStores({ userId, role }) {
  let where;
  if (role !== "superadmin") {
    const memberships = await StoreMembership.findAll({ where: { userId } });
    where = { storeId: memberships.map(({ storeId }) => storeId) };
  }
  return Store.findAll({ where, order: [["storeId", "ASC"]] });
}

export async function hasStoreAccess({ userId, role }, storeId, transaction) {
  if (role === "superadmin") {
    return Boolean(await Store.findByPk(storeId, { transaction }));
  }
  return Boolean(await StoreMembership.findOne({
    where: { userId, storeId },
    transaction,
  }));
}

export async function requireStoreUser(userId, storeId, transaction) {
  const user = await User.findByPk(userId, {
    attributes: ["userId", "role"],
    transaction,
  });
  if (!user || !(await hasStoreAccess(user, storeId, transaction))) {
    throw Object.assign(new Error("User does not have access to this store"), { status: 400 });
  }
}

export async function setUserStores(userId, storeIds, transaction) {
  const count = await Store.count({ where: { storeId: storeIds }, transaction });
  if (count !== storeIds.length) {
    throw Object.assign(new Error("Unknown store"), { status: 400 });
  }

  const memberships = await StoreMembership.findAll({ where: { userId }, transaction });
  const currentIds = memberships.map(({ storeId }) => storeId);
  const removedIds = currentIds.filter((storeId) => !storeIds.includes(storeId));
  const addedIds = storeIds.filter((storeId) => !currentIds.includes(storeId));
  if (removedIds.length) {
    await StoreMembership.destroy({ where: { userId, storeId: { [Op.in]: removedIds } }, transaction });
  }
  if (addedIds.length) {
    await StoreMembership.bulkCreate(addedIds.map((storeId) => ({ userId, storeId })), { transaction });
  }
}
