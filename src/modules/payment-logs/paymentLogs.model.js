import { DataTypes } from "sequelize";
import db from "../../config/database.js";
import { storeIdAttribute } from "../stores/stores.model.js";

const PaymentLogs = db.define(
   "paymentLogs",
   {
      storeId: { ...storeIdAttribute },
      paymentLogId: {
         type: DataTypes.INTEGER,
         primaryKey: true,
         autoIncrement: true,
      },
      orderId: {
         type: DataTypes.INTEGER,
         allowNull: false,
      },
      amountPaid: {
         type: DataTypes.INTEGER,
         allowNull: false,
      },
      changeReturned: {
         type: DataTypes.INTEGER,
         allowNull: false,
      },
   },
   {
      freezeTableName: true,
      timestamps: true,
   },
);

export default PaymentLogs;
