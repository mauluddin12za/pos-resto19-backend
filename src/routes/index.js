import express from "express";
const router = express.Router();

// TEMP: still using old routes (we’ll refactor later)
import usersRoutes from "../modules/users/users.routes.js";
import authRoutes from "../modules/auth/auth.routes.js";
import categoriesRoutes from "../modules/categories/categories.routes.js";
import menusRoutes from "../modules/menus/menus.routes.js";
import ordersRoutes from "../modules/orders/orders.routes.js";
import orderDetailssRoutes from "../modules/order-details/orderDetails.routes.js";
import expensesRoutes from "../modules/expenses/expenses.routes.js";
import storesRoutes from "../modules/stores/stores.routes.js";
import paymentLogsRoutes from "../modules/payment-logs/paymentLogs.routes.js";
import stockRoutes from "../modules/stock/stock.routes.js";

router.use("/auth", authRoutes);
router.use("/stores", storesRoutes);
router.use("/users", usersRoutes);
router.use("/categories", categoriesRoutes);
router.use("/menus", menusRoutes);
router.use("/stock", stockRoutes);
router.use("/expenses", expensesRoutes);
router.use("/orders", ordersRoutes);
router.use("/order-details", orderDetailssRoutes);
router.use("/payment-logs/entries", paymentLogsRoutes);
router.use("/payment-logs", ordersRoutes);

export default router;
