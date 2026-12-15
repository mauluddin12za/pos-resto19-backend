import { DataTypes } from "sequelize";
import db from "../../config/database.js";
import { storeIdAttribute } from "../stores/stores.model.js";
import User from "../users/users.model.js";

export const MAX_STOCK = 2_147_483_647;

export const StockItem = db.define("stockItems", {
  stockItemId: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  storeId: { ...storeIdAttribute },
  sku: { type: DataTypes.STRING(48), allowNull: true },
  name: { type: DataTypes.STRING(120), allowNull: false },
  unit: { type: DataTypes.STRING(32), allowNull: false },
  category: { type: DataTypes.STRING(64), allowNull: false, defaultValue: "" },
  location: { type: DataTypes.STRING(64), allowNull: false, defaultValue: "" },
  stock: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  reorderLevel: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  archivedAt: { type: DataTypes.DATE, allowNull: true },
}, { freezeTableName: true, timestamps: true });

export const StockMovement = db.define("stockMovements", {
  movementId: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  storeId: { ...storeIdAttribute },
  // This marker separates standalone entries from records created by the earlier stock draft.
  itemType: { type: DataTypes.ENUM("item"), allowNull: false, defaultValue: "item" },
  itemId: { type: DataTypes.INTEGER, allowNull: false },
  itemName: { type: DataTypes.STRING(255), allowNull: false },
  sku: { type: DataTypes.STRING(48), allowNull: true },
  unit: { type: DataTypes.STRING(32), allowNull: false },
  quantityChange: { type: DataTypes.BIGINT, allowNull: false },
  balance: { type: DataTypes.INTEGER, allowNull: false },
  source: { type: DataTypes.ENUM("opening", "manual"), allowNull: false },
  note: { type: DataTypes.STRING(240), allowNull: false, defaultValue: "" },
  userId: { type: DataTypes.INTEGER, allowNull: false },
}, { freezeTableName: true, timestamps: true, updatedAt: false });

StockMovement.belongsTo(User, { as: "actor", foreignKey: "userId", constraints: false });
