import { DataTypes } from "sequelize";
import db from "../../config/database.js";

export const DEFAULT_STORE_ID = "store-1";
export const STORE_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const storeIdAttribute = {
  type: DataTypes.STRING(64),
  allowNull: false,
  references: { model: "stores", key: "storeId" },
};

export const Store = db.define("stores", {
  storeId: { type: DataTypes.STRING(64), primaryKey: true },
  name: { type: DataTypes.STRING(100), allowNull: false },
}, { freezeTableName: true, timestamps: false });

export const StoreMembership = db.define("storeMemberships", {
  storeId: { ...storeIdAttribute, primaryKey: true },
  userId: { type: DataTypes.INTEGER, primaryKey: true },
}, { freezeTableName: true, timestamps: false });
