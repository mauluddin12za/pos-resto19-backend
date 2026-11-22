import { DataTypes } from "sequelize";
import db from "../../config/database.js";
import { storeIdAttribute } from "../stores/stores.model.js";

const Orders = db.define(
   "orders",
   {
      storeId: { ...storeIdAttribute },
      orderId: {
         type: DataTypes.INTEGER,
         primaryKey: true,
         autoIncrement: true,
      },
      userId: {
         type: DataTypes.INTEGER,
         allowNull: false,
      },
      total: {
         type: DataTypes.INTEGER,
         allowNull: false,
      },
      paymentMethod: {
         type: DataTypes.STRING,
      },
      paymentStatus: {
         type: DataTypes.STRING,
         defaultValue: "unpaid",
      },
   },
   {
      freezeTableName: true,
      timestamps: true,
   }
);

export default Orders;
