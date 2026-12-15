import { pathToFileURL } from "node:url";
import mysql from "mysql2/promise";
import db from "../src/config/database.js";

const migration = "003-standalone-stock";
const storeIdType = "VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin";

export async function migrateStock(connection) {
  const [[{ lockName }]] = await connection.query(
    "SELECT CONCAT('pos:stock:', SHA1(DATABASE())) AS lockName",
  );
  const [[{ acquired }]] = await connection.query("SELECT GET_LOCK(?, 30) AS acquired", [lockName]);
  if (acquired !== 1) throw new Error("Could not acquire the stock migration lock");

  try {
    const [stores] = await connection.query("SHOW TABLES LIKE 'stores'");
    if (!stores.length) {
      throw new Error("Run npm run migrate:multi-store before adding Manajemen Stok.");
    }
    const [applied] = await connection.query(
      "SELECT migrationId FROM schemaMigrations WHERE migrationId = ?", [migration],
    );
    if (applied.length) return false;

    await connection.query(`CREATE TABLE IF NOT EXISTS stockItems (
      stockItemId INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      storeId ${storeIdType} NOT NULL,
      sku VARCHAR(48) NULL,
      name VARCHAR(120) NOT NULL,
      unit VARCHAR(32) NOT NULL,
      category VARCHAR(64) NOT NULL DEFAULT '',
      location VARCHAR(64) NOT NULL DEFAULT '',
      stock INT NOT NULL DEFAULT 0,
      reorderLevel INT NOT NULL DEFAULT 0,
      archivedAt DATETIME NULL,
      createdAt DATETIME NOT NULL,
      updatedAt DATETIME NOT NULL,
      UNIQUE KEY uq_stockitems_store_sku (storeId, sku),
      KEY idx_stockitems_store_status (storeId, archivedAt, name),
      CONSTRAINT fk_stockitems_store FOREIGN KEY (storeId) REFERENCES stores (storeId)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);

    await connection.query(`CREATE TABLE IF NOT EXISTS stockMovements (
      movementId INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      storeId ${storeIdType} NOT NULL,
      itemType ENUM('item') NOT NULL DEFAULT 'item',
      itemId INT NOT NULL,
      itemName VARCHAR(255) NOT NULL,
      sku VARCHAR(48) NULL,
      unit VARCHAR(32) NOT NULL,
      quantityChange BIGINT NOT NULL,
      balance INT NOT NULL,
      source ENUM('opening', 'manual') NOT NULL,
      note VARCHAR(240) NOT NULL DEFAULT '',
      userId INT NOT NULL,
      createdAt DATETIME NOT NULL,
      KEY idx_stockmovements_store_date (storeId, createdAt, movementId),
      CONSTRAINT fk_stockmovements_store FOREIGN KEY (storeId) REFERENCES stores (storeId)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);

    // The earlier stock schema required an SKU. Keep its records and allow blank codes.
    const [[sku]] = await connection.query("SHOW COLUMNS FROM stockItems LIKE 'sku'");
    if (sku.Null !== "YES") {
      await connection.query("ALTER TABLE stockItems MODIFY COLUMN sku VARCHAR(48) NULL");
    }

    await connection.query("INSERT INTO schemaMigrations (migrationId) VALUES (?)", [migration]);
    return true;
  } finally {
    await connection.query("SELECT RELEASE_LOCK(?)", [lockName]);
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { host, port, username: user, password, database } = db.config;
  const connection = await mysql.createConnection({ host, port, user, password, database });
  try {
    const applied = await migrateStock(connection);
    console.log(applied ? "Migrasi Manajemen Stok selesai." : "Migrasi Manajemen Stok sudah diterapkan.");
  } finally {
    await connection.end();
  }
}
