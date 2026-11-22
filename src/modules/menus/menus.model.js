import { DataTypes } from "sequelize";
import db from "../../config/database.js";
import { storeIdAttribute } from "../stores/stores.model.js";

const Menus = db.define(
  "menus",
  {
    storeId: { ...storeIdAttribute },
    menuId: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },

    menuName: {
      type: DataTypes.STRING,
      allowNull: false,
    },

    menuDescription: {
      type: DataTypes.STRING,
      allowNull: true,
    },

    categoryId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },

    price: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
      validate: {
        min: 0,
      },
    },
    isCustomPrice: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    stock: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
    },

    menuImageUrl: {
      type: DataTypes.STRING,
      allowNull: true,
    },
  },
  {
    freezeTableName: true,
    timestamps: true,
  },
);

export default Menus;
