import { col, Op, where as compare } from "sequelize";
import db from "../../config/database.js";
import User from "../users/users.model.js";
import { MAX_STOCK, StockItem, StockMovement } from "./stock.model.js";

const lowStock = {
  stock: { [Op.gt]: 0 },
  [Op.and]: compare(col("stock"), Op.lte, col("reorderLevel")),
};
const outOfStock = { stock: { [Op.lte]: 0 } };

const inventoryError = (status, message) => Object.assign(new Error(message), { status });

function mapItem(row) {
  return {
    itemId: row.stockItemId,
    itemName: row.name,
    sku: row.sku,
    unit: row.unit,
    stock: row.stock,
    reorderLevel: row.reorderLevel,
    category: row.category,
    location: row.location,
    archivedAt: row.archivedAt,
  };
}

async function recordMovement(item, quantityChange, event, transaction) {
  const entry = await StockMovement.create({
    storeId: item.storeId,
    itemId: item.stockItemId,
    itemName: item.name,
    sku: item.sku,
    unit: item.unit,
    quantityChange,
    balance: item.stock,
    ...event,
  }, { transaction });
  const { itemType, ...movement } = entry.toJSON();
  return movement;
}

function addSearch(where, search, fields) {
  if (!search) return;
  where[Op.or] = fields.map((field) => ({ [field]: { [Op.substring]: search } }));
}

async function findPage(model, options, { page, pageSize }, map) {
  const { count, rows } = await model.findAndCountAll({
    ...options,
    limit: pageSize,
    offset: (page - 1) * pageSize,
  });
  const totalPages = Math.ceil(count / pageSize);
  return {
    data: rows.map(map),
    pagination: { currentPage: page, pageSize, totalItems: count, totalPages, hasNextPage: page < totalPages },
  };
}

async function lockItem(storeId, itemId, transaction) {
  const item = await StockItem.findOne({
    where: { storeId, stockItemId: itemId },
    transaction,
    lock: transaction.LOCK.UPDATE,
  });
  if (!item) throw inventoryError(404, "Catatan stok tidak ditemukan.");
  return item;
}

export async function getSummary(storeId) {
  const where = { storeId, archivedAt: null };
  const [active, low, out] = await Promise.all([
    StockItem.count({ where }),
    StockItem.count({ where: { ...where, ...lowStock } }),
    StockItem.count({ where: { ...where, ...outOfStock } }),
  ]);
  return { active, low, out };
}

export function getItems(storeId, query) {
  const { search, status } = query;
  const statusFilters = {
    active: {},
    low: lowStock,
    out: outOfStock,
    archived: { archivedAt: { [Op.not]: null } },
  };
  const where = { storeId, archivedAt: null, ...statusFilters[status] };
  addSearch(where, search, ["name", "sku", "category", "location"]);
  return findPage(StockItem, {
    where,
    order: [["name", "ASC"], ["stockItemId", "ASC"]],
  }, query, mapItem);
}

export const createItem = (storeId, { openingQuantity, ...data }, userId) =>
  db.transaction(async (transaction) => {
    const item = await StockItem.create({ ...data, sku: data.sku || null, storeId, stock: openingQuantity }, { transaction });
    if (openingQuantity > 0) {
      await recordMovement(item, openingQuantity, { source: "opening", userId, note: "Stok awal" }, transaction);
    }
    return mapItem(item);
  });

export const updateItem = (storeId, id, { archived, ...details }) =>
  db.transaction(async (transaction) => {
    const item = await lockItem(storeId, id, transaction);
    if (archived === true && item.stock > 0) {
      throw inventoryError(409, "Catat pengeluaran sisa stok sebelum mengarsipkan catatan ini.");
    }
    if (archived !== undefined) {
      details.archivedAt = archived ? item.archivedAt ?? new Date() : null;
    }
    if (details.sku === "") details.sku = null;
    await item.update(details, { transaction });
    return mapItem(item);
  });

export const adjustStock = (storeId, { itemId, kind, amount, note }, userId) =>
  db.transaction(async (transaction) => {
    const item = await lockItem(storeId, itemId, transaction);
    if (item.archivedAt) {
      throw inventoryError(409, "Pulihkan catatan ini sebelum mencatat mutasi stok.");
    }
    const change = kind === "in" ? amount : -amount;
    const balance = item.stock + change;
    if (balance < 0) {
      throw inventoryError(409, `Stok tersedia hanya ${item.stock.toLocaleString("id-ID")}.`);
    }
    if (balance > MAX_STOCK) throw inventoryError(409, "Jumlah melebihi batas stok.");

    await item.update({ stock: balance }, { transaction });
    return recordMovement(item, change, { source: "manual", userId, note }, transaction);
  });

export function getMovements(storeId, query) {
  const { search, kind } = query;
  const where = { storeId, itemType: "item" };
  if (kind) where.quantityChange = { [kind === "in" ? Op.gt : Op.lt]: 0 };
  addSearch(where, search, ["itemName", "sku", "note"]);
  return findPage(StockMovement, {
    where,
    attributes: { exclude: ["itemType"] },
    include: [{ model: User, as: "actor", attributes: ["userId", "name"], required: false }],
    order: [["createdAt", "DESC"], ["movementId", "DESC"]],
  }, query, (row) => row.toJSON());
}
