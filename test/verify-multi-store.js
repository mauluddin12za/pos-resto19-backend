import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import dotenv from "dotenv";
import jwt from "jsonwebtoken";
import mysql from "mysql2/promise";

dotenv.config({ quiet: true });

const source = process.env.DB_NAME;
const copy = `pos_store_verify_${randomUUID().replaceAll("-", "")}`;
const quote = mysql.escapeId;
const connection = await mysql.createConnection({
  host: process.env.DB_HOST,
  port: process.env.DB_PORT,
  user: process.env.DB_USER,
  password: process.env.DB_PASS,
  database: source,
  dateStrings: true,
});
let server;
let db;
let copyCreated = false;

const primaryKeys = {
  users: "userId",
  categories: "categoryId",
  menus: "menuId",
  orders: "orderId",
  orderdetails: "orderDetailId",
  paymentlogs: "paymentLogId",
  expenses: "expenseId",
};

try {
  const [tables] = await connection.query("SHOW TABLES");
  const tableNames = tables.map((row) => Object.values(row)[0]);
  assert.deepEqual(tableNames.map((name) => name.toLowerCase()).sort(), Object.keys(primaryKeys).sort(),
    "Use the pre-upgrade database or restore its backup to a separate schema");

  const [[sourceDefinition]] = await connection.query(`SHOW CREATE DATABASE ${quote(source)}`);
  const createCopy = sourceDefinition["Create Database"].replace(quote(source), quote(copy));
  await connection.query(createCopy);
  copyCreated = true;
  await connection.query(`USE ${quote(copy)}`);
  await connection.query("SET FOREIGN_KEY_CHECKS = 0");
  for (const table of tableNames) {
    const [[definition]] = await connection.query(`SHOW CREATE TABLE ${quote(source)}.${quote(table)}`);
    await connection.query(definition["Create Table"]);
  }
  await connection.beginTransaction();
  for (const table of tableNames) {
    await connection.query(`INSERT INTO ${quote(table)} SELECT * FROM ${quote(source)}.${quote(table)}`);
  }
  await connection.commit();
  await connection.query("SET FOREIGN_KEY_CHECKS = 1");

  const snapshots = new Map();
  for (const table of tableNames) {
    const key = primaryKeys[table.toLowerCase()];
    const [rows] = await connection.query(`SELECT * FROM ${quote(table)} ORDER BY ${quote(key)}`);
    assert.ok(rows.every((row) => !Object.hasOwn(row, "storeId")), "The copy must start with the single-store schema");
    snapshots.set(table.toLowerCase(), rows);
  }
  assert.ok(snapshots.get("orders").length && snapshots.get("orderdetails").length,
    "The source needs historical orders and order details");

  process.env.DB_NAME = copy;
  const { migrateMultiStore } = await import("../scripts/migrate-multi-store.js");
  assert.equal(await migrateMultiStore(connection), true);
  assert.equal(await migrateMultiStore(connection), false);

  for (const table of tableNames) {
    const lower = table.toLowerCase();
    const [rows] = await connection.query(`SELECT * FROM ${quote(table)} ORDER BY ${quote(primaryKeys[lower])}`);
    const before = snapshots.get(lower);
    assert.deepEqual(rows, lower === "users" ? before : before.map((row) => ({ ...row, storeId: "store-1" })));
  }
  const [[{ memberships }]] = await connection.query("SELECT COUNT(*) AS memberships FROM storeMemberships WHERE storeId = 'store-1'");
  assert.equal(memberships, snapshots.get("users").length);
  console.log(`Migration preserved every original row, including ${snapshots.get("orders").length} orders and ${snapshots.get("orderdetails").length} order lines.`);

  const { migrateStock } = await import("../scripts/migrate-stock.js");
  assert.equal(await migrateStock(connection), true);
  assert.equal(await migrateStock(connection), false);
  const [migratedMenus] = await connection.query("SELECT * FROM menus ORDER BY menuId");
  assert.deepEqual(migratedMenus, snapshots.get("menus").map((menu) => ({ ...menu, storeId: "store-1" })));

  ({ default: db } = await import("../src/config/database.js"));
  assert.equal(db.config.database, copy);
  db.options.logging = false;
  const { default: app } = await import("../src/app.js");
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const admin = snapshots.get("users").find(({ role }) => role === "superadmin");
  assert.ok(admin, "The source needs a superadmin account");
  const adminToken = jwt.sign({ userId: admin.userId, role: admin.role }, process.env.JWT_ACCESS_SECRET);

  async function api(path, { method = "GET", token = adminToken, store, body, status = 200 } = {}) {
    const headers = { Authorization: `Bearer ${token}` };
    if (store) headers["X-Store-Id"] = store;
    if (body) headers["Content-Type"] = "application/json";
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/v1${path}`, {
      method, headers, body: body && JSON.stringify(body),
    });
    assert.equal(response.status, status, `${method} ${path}`);
    return status === 204 ? undefined : response.json();
  }

  const historicalLine = snapshots.get("orderdetails").at(-1);
  const historicalOrder = snapshots.get("orders").find(({ orderId }) => orderId === historicalLine.orderId);
  const history = await api(`/orders/${historicalOrder.orderId}`);
  assert.equal(history.data.storeId, "store-1");
  assert.equal(history.data.total, historicalOrder.total);
  assert.equal(history.data.orderDetails.find(({ orderDetailId }) => orderDetailId === historicalLine.orderDetailId).price, historicalLine.price);
  assert.equal((await api("/orders")).pagination.totalItems, snapshots.get("orders").length);
  assert.equal((await api("/menus")).pagination.totalItems, snapshots.get("menus").length);
  assert.equal((await api("/expenses")).pagination.totalItems, snapshots.get("expenses").length);
  assert.equal((await api("/stock/movements")).pagination.totalItems, 0);

  await api("/stores", { method: "POST", body: { storeId: "store-2", name: "Store 2" }, status: 201 });
  assert.deepEqual((await api("/stores")).data.map(({ storeId }) => storeId), ["store-1", "store-2"]);
  assert.equal((await api("/orders", { store: "store-2" })).pagination.totalItems, 0);
  assert.equal((await api("/expenses", { store: "store-2" })).pagination.totalItems, 0);
  await api(`/orders/${historicalOrder.orderId}`, { store: "store-2", status: 404 });

  const username = `Staff${randomUUID().slice(0, 8)}`;
  const password = randomUUID();
  const { data: staff } = await api("/users", {
    method: "POST", body: { name: "Verification Staff", username, password, role: "admin", storeIds: ["store-1"] }, status: 201,
  });
  const login = await fetch(`http://127.0.0.1:${server.address().port}/api/v1/auth/login`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username, password }),
  });
  assert.equal(login.status, 200);
  const staffToken = login.headers.getSetCookie().find((cookie) => cookie.startsWith("accessToken=")).split(";")[0].slice("accessToken=".length);
  assert.deepEqual((await api("/stores", { token: staffToken })).data.map(({ storeId }) => storeId), ["store-1"]);
  await api("/menus", { store: "store-2", token: staffToken, status: 403 });
  await api("/stock/items", { store: "store-2", token: staffToken, status: 403 });
  await api("/stock/movements", { token: "", status: 401 });
  await api("/stores", { method: "POST", token: staffToken, body: { name: "Unauthorized Store" }, status: 403 });
  await api("/stores/store-1", { method: "PATCH", token: staffToken, body: { name: "Unauthorized rename" }, status: 403 });
  await api("/stores/store-2", { method: "DELETE", token: "", status: 401 });
  await api("/stores/store-2", { method: "DELETE", token: staffToken, status: 403 });
  await api("/stores/store-1", { method: "DELETE", status: 409 });
  await api("/stores/missing", { method: "DELETE", status: 404 });
  await api("/stores", { method: "POST", body: { name: " " }, status: 400 });
  const [firstGenerated, secondGenerated] = await Promise.all(
    ["  New Branch  ", "New Branch"].map((name) =>
      api("/stores", { method: "POST", body: { name }, status: 201 }),
    ),
  );
  assert.notEqual(firstGenerated.data.storeId, secondGenerated.data.storeId);
  for (const { data } of [firstGenerated, secondGenerated]) {
    assert.match(data.storeId, /^store-[a-f0-9]{16}$/);
    assert.equal(data.name, "New Branch");
    await api(`/stores/${data.storeId}`, { method: "DELETE", status: 204 });
  }
  await api("/stores", { method: "POST", body: { storeId: "unused-store", name: "Unused Store" }, status: 201 });
  await api("/stores", { method: "POST", body: { storeId: "unused-store", name: "Duplicate ID" }, status: 409 });
  await api("/stores/unused-store", { method: "DELETE", status: 204 });
  await api("/stores/unused-store", { method: "DELETE", status: 404 });
  await api("/stores/missing", { method: "PATCH", body: { name: "Missing store" }, status: 404 });
  await api("/stores/store-1", { method: "PATCH", body: { name: "    " }, status: 400 });
  await api("/stores/store-1", { method: "PATCH", body: { storeId: "different-id", name: "Downtown" }, status: 400 });
  const renamedStore = { storeId: "store-1", name: "Downtown" };
  assert.deepEqual((await api("/stores/store-1", { method: "PATCH", body: { name: "  Downtown  " } })).data, renamedStore);
  const renamedSecondStore = { storeId: "store-2", name: "Riverside" };
  assert.deepEqual((await api("/stores/store-2", { method: "PATCH", body: { name: renamedSecondStore.name } })).data, renamedSecondStore);
  assert.deepEqual((await api("/stores", { token: staffToken })).data, [renamedStore]);
  assert.equal((await api(`/orders/${historicalOrder.orderId}`, { token: staffToken })).data.orderId, historicalOrder.orderId);
  assert.equal(await migrateMultiStore(connection), false);
  assert.deepEqual((await api("/stores")).data, [renamedStore, renamedSecondStore]);
  console.log("Verified that a superadmin can rename both stores and Store 1 staff can still find its historical orders.");
  await api(`/users/${staff.userId}`, { method: "PATCH", body: { storeIds: ["store-1", "store-2"] } });
  await api("/stores/store-2", { method: "DELETE", status: 409 });
  assert.deepEqual((await api("/stores", { token: staffToken })).data.map(({ storeId }) => storeId), ["store-1", "store-2"]);

  const categoryName = `Verification ${randomUUID().slice(0, 8)}`;
  const menuName = `Shared item ${randomUUID().slice(0, 8)}`;
  async function createOffer(store, price, stock) {
    const { data } = await api("/categories", { store, method: "POST", body: { categoryName }, status: 201 });
    const [{ categoryId }] = data;
    const { data: menu } = await api("/menus", {
      store, method: "POST", body: { menuName, categoryId, price, stock }, status: 201,
    });
    return menu;
  }
  const first = await createOffer("store-1", 11000, 17);
  const second = await createOffer("store-2", 18000, 9);
  assert.deepEqual((await api("/stock/items", { store: "store-2" })).data, []);
  const supply = { name: menuName, sku: "SUP-TEST", unit: "rol", openingQuantity: 8, reorderLevel: 4 };
  const stocked = await api("/stock/items", { method: "POST", store: "store-2", body: supply, status: 201 });
  await api("/stock/items", { method: "POST", store: "store-2", body: supply, status: 409 });
  await api("/stock/items", { method: "POST", body: supply, status: 201 });
  await api("/stores", { method: "POST", body: { storeId: "stocked-store", name: "Stocked Store" }, status: 201 });
  await createOffer("stocked-store", 13000, 2);
  await api("/stores/stocked-store", { method: "DELETE", status: 409 });
  await api(`/menus/${first.menuId}`, { store: "store-2", method: "PATCH", body: { stock: 1 }, status: 404 });
  await api(`/menus/${second.menuId}`, { store: "store-2", method: "PATCH", body: { categoryId: first.categoryId }, status: 400 });
  await api(`/menus/${first.menuId}`, { method: "PATCH", body: { stock: 19, price: 12000 } });
  const orderItems = [{ menuId: second.menuId, price: 12000, quantity: 2 }];
  await api("/orders", {
    store: "store-1", method: "POST", body: { userId: staff.userId, items: orderItems }, status: 404,
  });
  await api("/orders", {
    store: "store-2", method: "POST", body: { userId: staff.userId, items: [...orderItems, { ...orderItems[0], quantity: 8 }] }, status: 400,
  });
  assert.equal((await api(`/menus/${second.menuId}`, { store: "store-2" })).data.stock, 9);
  const { data: order } = await api("/orders", {
    store: "store-2", token: staffToken, method: "POST",
    body: { userId: staff.userId, items: orderItems }, status: 201,
  });
  assert.equal(order.total, 36000);
  const { data: orderWithDetails } = await api(`/orders/${order.orderId}`, { store: "store-2" });
  const [orderLine] = orderWithDetails.orderDetails;
  assert.equal(orderLine.price, 18000);
  assert.equal((await api(`/menus/${second.menuId}`, { store: "store-2" })).data.stock, 7);
  const { data: untouched } = await api(`/menus/${first.menuId}`);
  assert.deepEqual([untouched.price, untouched.stock], [12000, 19]);
  assert.deepEqual((await api("/orders", { store: "store-2" })).data.map(({ orderId }) => orderId), [order.orderId]);
  const { data: defaultOrders, pagination } = await api("/orders");
  assert.equal(pagination.totalItems, snapshots.get("orders").length);
  assert.ok(defaultOrders.every(({ orderId }) => orderId !== order.orderId));
  await api(`/order-details/${orderLine.orderDetailId}`, { status: 404 });
  await api(`/orders/${order.orderId}/payment`, { method: "PATCH", body: { paymentMethod: "CASH", paymentStatus: "paid" }, status: 404 });
  console.log("Store 2 charged 18,000 per item, reduced its stock from 9 to 7, and kept the order out of Store 1.");

  await api(`/orders/${order.orderId}/payment`, {
    store: "store-2", method: "PATCH", body: { paymentMethod: "CASH", paymentStatus: "paid" },
  });
  const { data: log } = await api("/payment-logs/entries", {
    store: "store-2", method: "POST", body: { orderId: order.orderId, amountPaid: 40000, changeReturned: 4000 }, status: 201,
  });
  await api(`/payment-logs/entries/${log.paymentLogId}`, { status: 404 });
  await api(`/menus/${second.menuId}`, { store: "store-2", method: "PATCH", body: { price: 19000 } });
  const { data: revisedOrder } = await api(`/orders/${order.orderId}`, {
    store: "store-2", method: "PATCH", body: { items: [{ menuId: second.menuId, orderDetailId: orderLine.orderDetailId, quantity: 3 }] },
  });
  assert.equal(revisedOrder.total, 54000);
  const { data: { orderDetails: [updatedLine] } } = await api(`/orders/${order.orderId}`, { store: "store-2" });
  const { data: editedLine } = await api(`/order-details/${updatedLine.orderDetailId}`, {
    store: "store-2", method: "PATCH", body: { quantity: 4, price: 1, subtotal: 1 },
  });
  assert.deepEqual([editedLine.price, editedLine.subtotal], [18000, 72000]);
  await api(`/orders/${order.orderId}`, { store: "store-2", method: "DELETE" });
  assert.equal((await api(`/menus/${second.menuId}`, { store: "store-2" })).data.stock, 9);
  await api(`/payment-logs/entries/${log.paymentLogId}`, { store: "store-2", status: 404 });

  const stockHistory = (await api("/stock/movements", { store: "store-2" })).data;
  assert.deepEqual(stockHistory.map(({ source, balance }) => [source, balance]), [["opening", 8]]);
  assert.equal((await api("/stock/items", { store: "store-2" })).data[0].stock, 8);
  await api("/stock/movements", {
    method: "POST", store: "store-2", body: { itemType: "menu", itemId: second.menuId, kind: "in", amount: 4 }, status: 400,
  });

  const itemIssue = { itemId: stocked.data.itemId, kind: "out", amount: 5 };
  const responses = await Promise.all([1, 2].map(() => fetch(
    `http://127.0.0.1:${server.address().port}/api/v1/stock/movements`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${staffToken}`, "Content-Type": "application/json", "X-Store-Id": "store-2" },
      body: JSON.stringify(itemIssue),
    },
  )));
  assert.deepEqual(responses.map(({ status }) => status).sort(), [201, 409]);
  assert.equal((await api(`/stock/items?status=low&search=${encodeURIComponent(menuName)}`, { store: "store-2" })).data[0].stock, 3);
  assert.equal((await api("/stock/items")).data[0].stock, 8);
  assert.equal((await api(`/menus/${second.menuId}`, { store: "store-2" })).data.stock, 9);
  assert.deepEqual((await api("/stock/summary", { store: "store-2" })).data, { active: 1, low: 1, out: 0 });
  const supplyPath = `/stock/items/${stocked.data.itemId}`;
  await api(supplyPath, { store: "store-2", method: "PATCH", body: { archived: true }, status: 409 });
  await api("/stock/movements", { method: "POST", store: "store-2", body: { ...itemIssue, amount: 3 }, status: 201 });
  await api(supplyPath, { store: "store-2", method: "PATCH", body: { archived: true } });
  assert.equal((await api("/stock/items?status=archived", { store: "store-2" })).data[0].itemId, stocked.data.itemId);
  await api("/stock/movements", { method: "POST", store: "store-2", body: { ...itemIssue, kind: "in" }, status: 409 });
  await api(supplyPath, { store: "store-2", method: "PATCH", body: { archived: false } });
  const historyOut = await api("/stock/movements?kind=out", { store: "store-2" });
  assert.equal(historyOut.pagination.totalItems, 2);
  assert.equal(historyOut.data.find(({ quantityChange }) => Number(quantityChange) === -5).actor.userId, staff.userId);
  for (const name of ["Catatan stok A", "Catatan stok B"]) {
    const { data } = await api("/stock/items", { method: "POST", store: "store-2", body: { name, unit: "buah" }, status: 201 });
    assert.equal(data.sku, null);
  }
  const { data: cleared } = await api(supplyPath, { method: "PATCH", store: "store-2", body: { sku: "" } });
  assert.equal(cleared.sku, null);
  console.log("Verified independent stock records, optional codes, store isolation, and concurrent stock issues.");

  await api(`/users/${staff.userId}`, { method: "PATCH", body: { storeIds: ["store-2"] } });
  assert.equal(await migrateMultiStore(connection), false);
  await api("/menus", { token: staffToken, status: 403 });
  assert.deepEqual((await api("/stores", { token: staffToken })).data.map(({ storeId }) => storeId), ["store-2"]);
  console.log("Verified login, membership changes, historical reads, menu updates, failed checkouts, payment, order edits, and stock restoration.");
} finally {
  if (server) await new Promise((resolve) => server.close(resolve));
  try {
    if (db) await db.close();
    if (copyCreated) await connection.query(`DROP DATABASE ${quote(copy)}`);
  } finally {
    await connection.end();
  }
}
