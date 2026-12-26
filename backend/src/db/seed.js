import "dotenv/config";
import path from "node:path";
import { openSqliteDatabase } from "./sqlite.js";
import { BASE_UNITS, CATEGORIES } from "./seed-data.js";

function readSeedStats(database) {
  const unitCountRow = database.prepare("SELECT count(*) as count FROM product_units").get();
  const catCountRow = database.prepare("SELECT count(*) as count FROM product_categories").get();

  return {
    units: unitCountRow.count,
    categories: catCountRow.count
  };
}

function resolveSeedDatabasePath(targetDbPath) {
  if (targetDbPath) {
    return targetDbPath;
  }
  return path.resolve(import.meta.dirname, "../../data/rms.db");
}

export async function seedDatabase(targetDbPath) {
  const resolvedPath = resolveSeedDatabasePath(targetDbPath);
  const database = openSqliteDatabase(resolvedPath);

  try {
    const insertUnitStmt = database.prepare(`
      INSERT OR IGNORE INTO product_units (unit_id, unit_name, is_active)
      VALUES (?, ?, 1)
    `);
    for (let unitIndex = 0; unitIndex < BASE_UNITS.length; unitIndex = unitIndex + 1) {
      const unitName = BASE_UNITS[unitIndex];
      insertUnitStmt.run("unit_" + String(unitIndex + 1), unitName);
    }

    const insertCatStmt = database.prepare(`
      INSERT INTO product_categories (category_id, category_name, description, is_active)
      VALUES (?, ?, ?, 1)
      ON CONFLICT(category_id) DO UPDATE SET
        category_name = excluded.category_name,
        description = excluded.description,
        is_active = excluded.is_active
    `);
    for (let categoryIndex = 0; categoryIndex < CATEGORIES.length; categoryIndex = categoryIndex + 1) {
      const categoryItem = CATEGORIES[categoryIndex];
      insertCatStmt.run(
        categoryItem.category_id,
        categoryItem.category_name,
        categoryItem.description
      );
    }

    return readSeedStats(database);
  } finally {
    database.close();
  }
}

const isMain = process.argv[1] && process.argv[1].endsWith("seed.js");
if (isMain) {
  const databasePath = process.env.DATABASE_PATH;
  console.log("Seeding base units and categories...");
  const stats = await seedDatabase(databasePath);
  console.log("Database seeded successfully!");
  console.log("  Units:      " + stats.units);
  console.log("  Categories: " + stats.categories);
}
