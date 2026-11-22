import { DataTypes } from "sequelize";
import db from "../../config/database.js";
import { storeIdAttribute } from "../stores/stores.model.js";

const Categories = db.define(
   "categories",
   {
      storeId: { ...storeIdAttribute },
      categoryId: {
         type: DataTypes.INTEGER,
         primaryKey: true,
         autoIncrement: true,
      },
      categoryName: {
         type: DataTypes.STRING,
         allowNull: false,
      },
   },
   {
      freezeTableName: true,
      timestamps: true,
   },
);

export default Categories;
