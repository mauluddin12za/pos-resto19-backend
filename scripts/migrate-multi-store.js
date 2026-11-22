import { pathToFileURL } from "node:url";
import mysql from "mysql2/promise";
import db from "../src/config/database.js";
import { DEFAULT_STORE_ID } from "../src/modules/stores/stores.model.js";

const migration = "001-multi-store";
const storeIdType = "VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin";
const legacyTables = ["users", "categories", "menus", "orders", "orderDetails", "paymentLogs", "expenses"];

export async function migrateMultiStore(connection) {
  const [[{ lockName }]] = await connection.query(
    "SELECT CONCAT('pos:multi-store:', SHA1(DATABASE())) AS lockName",
  );
  const [[{ acquired }]] = await connection.query("SELECT GET_LOCK(?, 30) AS acquired", [lockName]);
  if (acquired !== 1) throw new Error("Could not acquire the multi-store migration lock");

  try {
    const [tables] = await connection.query("SHOW TABLES");
    const tableNames = new Map(tables.map((row) => {
      const name = Object.values(row)[0];
      return [name.toLowerCase(), name];
    }));
    for (const table of legacyTables) {
      if (!tableNames.has(table.toLowerCase())) throw new Error(`Missing legacy table: ${table}`);
    }
    const table = (name) => mysql.escapeId(tableNames.get(name.toLowerCase()));

    await connection.query(`CREATE TABLE IF NOT EXISTS schemaMigrations (
      migrationId VARCHAR(64) NOT NULL PRIMARY KEY
    ) ENGINE=InnoDB`);
    const [applied] = await connection.query("SELECT migrationId FROM schemaMigrations WHERE migrationId = ?", [migration]);
    if (applied.length) return false;

    await connection.query(`CREATE TABLE IF NOT EXISTS stores (
      storeId ${storeIdType} NOT NULL PRIMARY KEY,
      name VARCHAR(100) NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
    await connection.query(
      "INSERT INTO stores (storeId, name) VALUES (?, ?) ON DUPLICATE KEY UPDATE storeId = VALUES(storeId)",
      [DEFAULT_STORE_ID, "Store 1"],
    );

    const [[userIdColumn]] = await connection.query(`SHOW COLUMNS FROM ${table("users")} LIKE 'userId'`);
    if (!userIdColumn.Extra.includes("auto_increment")) {
      await connection.query(`ALTER TABLE ${table("users")} MODIFY userId ${userIdColumn.Type} NOT NULL AUTO_INCREMENT`);
    }
    await connection.query(`CREATE TABLE IF NOT EXISTS storeMemberships (
      storeId ${storeIdType} NOT NULL,
      userId ${userIdColumn.Type} NOT NULL,
      PRIMARY KEY (storeId, userId),
      KEY idx_memberships_user (userId),
      CONSTRAINT fk_membership_store FOREIGN KEY (storeId) REFERENCES stores (storeId),
      CONSTRAINT fk_membership_user FOREIGN KEY (userId) REFERENCES ${table("users")} (userId) ON DELETE CASCADE
    ) ENGINE=InnoDB`);

    for (const name of legacyTables.slice(1)) {
      const [columns] = await connection.query(`SHOW COLUMNS FROM ${table(name)} LIKE 'storeId'`);
      if (!columns.length) {
        await connection.query(`ALTER TABLE ${table(name)} ADD COLUMN storeId ${storeIdType} NULL`);
      }
      await connection.query(`UPDATE ${table(name)} SET storeId = ? WHERE storeId IS NULL`, [DEFAULT_STORE_ID]);
      if (!columns.length || columns[0].Null === "YES") {
        await connection.query(`ALTER TABLE ${table(name)} MODIFY storeId ${storeIdType} NOT NULL`);
      }
      await addConstraint(connection, table(name), `fk_${name.toLowerCase()}_store`,
        "FOREIGN KEY (storeId) REFERENCES stores (storeId)");
    }

    const scopedKeys = [
      ["categories", "categoryId"],
      ["menus", "menuId"],
      ["orders", "orderId"],
    ];
    for (const [name, key] of scopedKeys) {
      await addConstraint(connection, table(name), `uq_${name}_store_id`, `UNIQUE (storeId, ${key})`);
    }

    const scopedRelationships = [
      ["menus", "categoryId", "categories", "RESTRICT"],
      ["orderDetails", "orderId", "orders", "CASCADE"],
      ["orderDetails", "menuId", "menus", "RESTRICT"],
      ["paymentLogs", "orderId", "orders", "CASCADE"],
    ];
    for (const [child, key, parent, onDelete] of scopedRelationships) {
      await addConstraint(connection, table(child), `fk_${child.toLowerCase()}_store_${parent}`,
        `FOREIGN KEY (storeId, ${key}) REFERENCES ${table(parent)} (storeId, ${key}) ON DELETE ${onDelete}`);
    }

    await connection.beginTransaction();
    try {
      await connection.query(
        `INSERT INTO storeMemberships (storeId, userId)
         SELECT ?, userId FROM ${table("users")} ON DUPLICATE KEY UPDATE userId = VALUES(userId)`,
        [DEFAULT_STORE_ID],
      );
      await connection.query("INSERT INTO schemaMigrations (migrationId) VALUES (?)", [migration]);
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    }
    return true;
  } finally {
    await connection.query("SELECT RELEASE_LOCK(?)", [lockName]);
  }
}

async function addConstraint(connection, table, name, definition) {
  const [constraints] = await connection.query(
    `SELECT 1 FROM information_schema.TABLE_CONSTRAINTS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND CONSTRAINT_NAME = ?`,
    [table.slice(1, -1), name],
  );
  if (!constraints.length) {
    await connection.query(`ALTER TABLE ${table} ADD CONSTRAINT ${mysql.escapeId(name)} ${definition}`);
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { host, port, username: user, password, database } = db.config;
  const connection = await mysql.createConnection({ host, port, user, password, database });
  try {
    const applied = await migrateMultiStore(connection);
    console.log(applied ? "Multi-store migration applied." : "Multi-store migration already applied.");
  } finally {
    await connection.end();
  }
}
