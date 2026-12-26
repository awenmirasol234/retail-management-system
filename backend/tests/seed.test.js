import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { openSqliteDatabase } from "../src/db/sqlite.js";
import { seedDatabase } from "../src/db/seed.js";

let activeDatabase = null;
let activeTempDir = null;

afterEach(function cleanup() {
  if (activeDatabase) {
    activeDatabase.close();
    activeDatabase = null;
  }
  if (activeTempDir) {
    fs.rmSync(activeTempDir, { recursive: true, force: true });
    activeTempDir = null;
  }
});

describe("seedDatabase", function () {
  it("seeds base units and product categories only", async function () {
    activeTempDir = fs.mkdtempSync(path.join(os.tmpdir(), "store-seed-test-"));
    const databasePath = path.join(activeTempDir, "rms.db");

    const stats = await seedDatabase(databasePath);

    expect(stats.units).toBe(28);
    expect(stats.categories).toBe(20);

    activeDatabase = openSqliteDatabase(databasePath);
    const catRows = activeDatabase
      .prepare("SELECT category_name FROM product_categories ORDER BY category_name ASC")
      .all();
    expect(catRows.length).toBe(20);
    const catNames = catRows.map(function (row) {
      return row.category_name;
    });
    expect(catNames.includes("Beverages")).toBe(true);
    expect(catNames.includes("Biscuits & Crackers")).toBe(true);
    expect(catNames.includes("Instant Food")).toBe(true);

    const unitRows = activeDatabase
      .prepare("SELECT unit_name FROM product_units ORDER BY rowid ASC")
      .all();
    expect(unitRows.length).toBe(28);
    expect(unitRows[0].unit_name).toBe("Piece (pc)");
    expect(unitRows[27].unit_name).toBe("Sheet");

    const productCount = activeDatabase.prepare("SELECT count(*) AS count FROM products").get();
    const supplierCount = activeDatabase.prepare("SELECT count(*) AS count FROM suppliers").get();
    expect(productCount.count).toBe(0);
    expect(supplierCount.count).toBe(0);
  });

  it("is idempotent and preserves existing products when re-seeded", async function () {
    activeTempDir = fs.mkdtempSync(path.join(os.tmpdir(), "store-seed-test-"));
    const databasePath = path.join(activeTempDir, "rms.db");

    await seedDatabase(databasePath);

    activeDatabase = openSqliteDatabase(databasePath);
    activeDatabase
      .prepare(`
        INSERT INTO products (
          product_id, category_id, product_name, base_unit,
          current_stock_int, cost_price_int, selling_price_int,
          reorder_level_int, allow_custom_amount, is_active, created_at, updated_at
        ) VALUES (
          'prod-keep-1', 'cat_beverages', 'Bottled Water', 'piece',
          10000, 1000, 1500, 0, 0, 1, '2026-11-20T00:00:00.000Z', '2026-11-20T00:00:00.000Z'
        )
      `)
      .run();
    activeDatabase.close();
    activeDatabase = null;

    const stats = await seedDatabase(databasePath);
    expect(stats.units).toBe(28);
    expect(stats.categories).toBe(20);

    activeDatabase = openSqliteDatabase(databasePath);
    const preserved = activeDatabase
      .prepare("SELECT product_name FROM products WHERE product_id = 'prod-keep-1'")
      .get();
    expect(preserved.product_name).toBe("Bottled Water");
  });
});
