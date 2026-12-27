import { afterEach, describe, expect, it } from "vitest";
import { createSqliteUnitOfWork, openSqliteDatabase } from "../src/db/sqlite.js";
import { createDefaultIdGenerator } from "../src/shared/ports.js";
import {
  createSqliteInventoryTransactionRepository,
  createSqliteProductRepository,
  createSqliteSellingOptionRepository
} from "../src/inventory/sqlite-repo.js";
import { createProduct as _createProduct } from "../src/inventory/product-use-cases.js";
import { createSqliteSalesRepository } from "../src/sales/sqlite-repo.js";
import { PAYMENT_METHODS } from "../src/sales/domain.js";
import { processSale as _processSale } from "../src/sales/sale-use-cases.js";
import { processReturn as _processReturn } from "../src/sales/return-use-cases.js";
import { createSqliteReportsRepository } from "../src/reports/sqlite-repo.js";
import {
  getCategorySales as _getCategorySales,
  getDailyBreakdown as _getDailyBreakdown,
  getReportsSummary,
  getStockMovementReport,
  getTopProducts as _getTopProducts,
  getTransactionsReport
} from "../src/reports/use-cases.js";
import {
  buildCategorySales,
  buildDailyBreakdown,
  buildTopProducts,
  calculateInventoryValuationInt,
  calculateNetProfitInt,
  calculateTotalCogsInt,
  calculateTotalItemsSoldInt,
  countLowStockProducts,
  countOutOfStockProducts,
  resolveReportDate
} from "../src/reports/domain.js";
import { ValidationError } from "../src/shared/errors.js";

let activeDatabase = null;

afterEach(function cleanup() {
  if (activeDatabase) {
    activeDatabase.close();
    activeDatabase = null;
  }
});

describe("reports SQLite repository", function () {
  it("computes daily summary, COGS profit, inventory valuation, and top products", async function () {
    const database = openSqliteDatabase(":memory:");
    activeDatabase = database;

    const deps = {
      idGenerator: createDefaultIdGenerator(),
      clock: {
        nowIso() {
          return "2026-11-20T02:00:00.000Z";
        },
        todayManilaCompact() {
          return "20261120";
        },
        todayManilaIsoDate() {
          return "2026-11-20";
        }
      },
      unitOfWork: createSqliteUnitOfWork(database),
      productRepository: createSqliteProductRepository(database),
      sellingOptionRepository: createSqliteSellingOptionRepository(database),
      inventoryTransactionRepository: createSqliteInventoryTransactionRepository(database),
      salesRepository: createSqliteSalesRepository(database)
    };

    const createProduct = function (input) { return _createProduct(deps, input); };
    const processSale = function (input) { return _processSale(deps, input); };
    const reportsRepo = createSqliteReportsRepository(database);
    const reportDeps = {
      reportsRepository: reportsRepo,
      clock: deps.clock
    };
    const getSummary = function (input) { return getReportsSummary(reportDeps, input); };
    const getTopProducts = function (input) { return _getTopProducts(reportDeps, input); };
    const getDailyBreakdown = function (input) { return _getDailyBreakdown(reportDeps, input); };
    const getCategorySales = function (input) { return _getCategorySales(reportDeps, input); };
    const getStockMovements = function (input) { return getStockMovementReport(reportDeps, input); };
    const getTransactions = function (input) { return getTransactionsReport(reportDeps, input); };

    const water = await createProduct({
      product_name: "Bottled Water",
      base_unit: "piece",
      current_stock: 10,
      cost_price: 10,
      selling_price: 15,
      reorder_level: 8
    });

    const saleResult = await processSale({
      items: [{ product_id: water.product_id, quantity: 4 }],
      payment_method: PAYMENT_METHODS.CASH,
      amount_paid: 100,
      created_by: "owner"
    });
    const processReturn = function (input) { return _processReturn(deps, input); };

    const summary = await getSummary({ from: "2026-11-20", to: "2026-11-20" });
    expect(summary.sale_count).toBe(1);
    expect(summary.total_items_sold).toBe(4);
    expect(summary.gross_sales).toBe(60);
    expect(summary.net_sales).toBe(60);
    expect(summary.cogs).toBe(40);
    expect(summary.net_profit).toBe(20);
    expect(summary.low_stock_count).toBe(1);
    expect(summary.inventory_valuation).toBe(60);

    const topProducts = await getTopProducts({ from: "2026-11-20", to: "2026-11-20", limit: 5 });
    expect(topProducts.length).toBe(1);
    expect(topProducts[0].quantity_sold).toBe(4);
    expect(topProducts[0].revenue).toBe(60);
    expect(topProducts[0].profit).toBe(20);
    expect(topProducts[0].image_url).toBe(null);

    const daily = await getDailyBreakdown({ from: "2026-11-20", to: "2026-11-20" });
    expect(daily.length).toBe(1);
    expect(daily[0].date).toBe("2026-11-20");
    expect(daily[0].profit).toBe(20);

    const categories = await getCategorySales({ from: "2026-11-20", to: "2026-11-20" });
    expect(categories.length).toBe(1);
    expect(categories[0].revenue).toBe(60);
    expect(categories[0].profit).toBe(20);

    const movements = await getStockMovements({ from: "2026-11-20", to: "2026-11-20" });
    expect(movements.length).toBeGreaterThanOrEqual(1);

    const txs = await getTransactions({ from: "2026-11-20", to: "2026-11-20" });
    expect(txs.length).toBe(1);
    expect(txs[0].total_amount).toBe(60);
    expect(txs[0].payment_method).toBe(PAYMENT_METHODS.CASH);

    await processReturn({
      sale_id: saleResult.sale.sale_id,
      items: [{ sale_item_id: saleResult.items[0].sale_item_id, quantity: 1 }],
      remarks: "Returned",
      created_by: "owner"
    });

    const returnedSummary = await getSummary({ from: "2026-11-20", to: "2026-11-20" });
    expect(returnedSummary.net_sales).toBe(45);
    expect(returnedSummary.total_items_sold).toBe(3);

    const returnedTopProducts = await getTopProducts({
      from: "2026-11-20",
      to: "2026-11-20",
      limit: 5
    });
    expect(returnedTopProducts[0].quantity_sold).toBe(3);
    expect(returnedTopProducts[0].revenue).toBe(45);

    const returnedDaily = await getDailyBreakdown({
      from: "2026-11-20",
      to: "2026-11-20"
    });
    expect(returnedDaily[0].gross_sales).toBe(45);

    const returnedCategories = await getCategorySales({
      from: "2026-11-20",
      to: "2026-11-20"
    });
    expect(returnedCategories[0].revenue).toBe(45);
  });

  it("validates report date format, calendar dates, and net profit calculations", function () {
    expect(resolveReportDate("2026-11-20", "2026-11-01", "from")).toBe("2026-11-20");
    expect(resolveReportDate("", "2026-11-01", "from")).toBe("2026-11-01");
    expect(resolveReportDate(null, "2026-11-01", "from")).toBe("2026-11-01");

    expect(function () {
      resolveReportDate("2026/11/20", "2026-11-01", "from");
    }).toThrow(ValidationError);

    expect(function () {
      resolveReportDate("2026-02-30", "2026-11-01", "from");
    }).toThrow(ValidationError);

    expect(calculateNetProfitInt(10000, 6000, 1000)).toBe(3000);
  });

  it("rejects report ranges where the start is after the end", async function () {
    const getSummary = function (input) { return getReportsSummary({
      reportsRepository: {},
      clock: {
        todayManilaIsoDate() {
          return "2026-11-20";
        }
      }
    }, input); };

    await expect(
      getSummary({ from: "2026-11-21", to: "2026-11-20" })
    ).rejects.toThrow(ValidationError);
  });

  it("includes returns as negative product activity on the return date", async function () {
    const database = openSqliteDatabase(":memory:");
    activeDatabase = database;
    database.prepare(`
      INSERT INTO products (
        product_id, product_name, base_unit, cost_price_int,
        selling_price_int, created_at, updated_at
      ) VALUES ('product-cross-day', 'Cross Day Product', 'piece', 1000, 1500, ?, ?)
    `).run("2026-11-20T02:00:00.000Z", "2026-11-20T02:00:00.000Z");
    database.prepare(`
      INSERT INTO sales_transactions (
        sale_id, receipt_number, payment_method, subtotal_amount_int,
        total_amount_int, created_by, created_at
      ) VALUES ('sale-cross-day', '20261120-0001', 'CASH', 1500, 1500, 'owner', ?)
    `).run("2026-11-20T02:00:00.000Z");
    database.prepare(`
      INSERT INTO sales_items (
        sale_item_id, sale_id, product_id, option_name_snapshot,
        quantity_int, base_quantity_int, unit_price_int, unit_cost_int,
        subtotal_int
      ) VALUES ('item-cross-day', 'sale-cross-day', 'product-cross-day', 'piece', 10000, 10000, 1500, 1000, 1500)
    `).run();
    database.prepare(`
      INSERT INTO sales_returns (
        return_id, sale_id, total_refund_amount_int, remarks, created_by, created_at
      ) VALUES ('return-cross-day', 'sale-cross-day', 1500, 'Returned', 'owner', ?)
    `).run("2026-11-21T02:00:00.000Z");
    database.prepare(`
      INSERT INTO sales_return_items (
        return_item_id, return_id, sale_item_id, product_id,
        quantity_int, base_quantity_int, refund_amount_int
      ) VALUES ('return-item-cross-day', 'return-cross-day', 'item-cross-day', 'product-cross-day', 10000, 10000, 1500)
    `).run();

    const reportDeps = {
      reportsRepository: createSqliteReportsRepository(database),
      clock: {
        todayManilaIsoDate() {
          return "2026-11-21";
        }
      }
    };
    const summary = await getReportsSummary(reportDeps, {
      from: "2026-11-21",
      to: "2026-11-21"
    });
    const topProducts = await _getTopProducts(reportDeps, {
      from: "2026-11-21",
      to: "2026-11-21",
      limit: 10
    });

    expect(summary.total_items_sold).toBe(-1);
    expect(summary.total_refunds).toBe(15);
    expect(summary.cogs).toBe(-10);
    expect(summary.net_profit).toBe(-5);
    expect(topProducts[0].quantity_sold).toBe(-1);
    expect(topProducts[0].revenue).toBe(-15);
  });

  it("computes report helpers from scaled integer rows", function () {
    const itemRows = [
      {
        product_id: "prod-1",
        product_name: "Rice",
        image_url: "/uploads/rice.png",
        base_unit: "kg",
        manila_date: "2026-11-20",
        base_quantity_int: 25000,
        unit_cost_int: 1000,
        subtotal_int: 5000
      },
      {
        product_id: "prod-1",
        product_name: "Rice",
        base_unit: "kg",
        manila_date: "2026-11-21",
        base_quantity_int: 10000,
        unit_cost_int: 1000,
        subtotal_int: 2000
      }
    ];

    expect(calculateTotalCogsInt(itemRows)).toBe(3500);

    const topProducts = buildTopProducts(itemRows, 5);
    expect(topProducts.length).toBe(1);
    expect(topProducts[0].quantity_sold).toBe(3.5);
    expect(topProducts[0].revenue).toBe(70);
    expect(topProducts[0].profit).toBe(35);
    expect(topProducts[0].image_url).toBe("/uploads/rice.png");
    expect(buildTopProducts(itemRows, 1).length).toBe(1);

    const dailyRows = [
      { manila_date: "2026-11-20", sale_count: 2, gross_sales_int: 5000 },
      { manila_date: "2026-11-21", sale_count: 1, gross_sales_int: 2000 }
    ];
    expect(buildDailyBreakdown(dailyRows, itemRows)).toEqual([
      { date: "2026-11-20", sale_count: 2, gross_sales: 50, profit: 25 },
      { date: "2026-11-21", sale_count: 1, gross_sales: 20, profit: 10 }
    ]);

    expect(
      countOutOfStockProducts([
        { current_stock_int: 0 },
        { current_stock_int: -1000 },
        { current_stock_int: 5000 }
      ])
    ).toBe(2);

    expect(calculateTotalItemsSoldInt([
      { quantity_int: 20000 },
      { quantity_int: 15000 }
    ])).toBe(35000);

    const categoryItemRows = [
      {
        category_id: "cat-1",
        category_name: "Beverages",
        quantity_int: 20000,
        base_quantity_int: 20000,
        subtotal_int: 3000,
        unit_cost_int: 1000
      },
      {
        category_id: "cat-1",
        category_name: "Beverages",
        quantity_int: 10000,
        base_quantity_int: 10000,
        subtotal_int: 1500,
        unit_cost_int: 1000
      }
    ];
    const catSales = buildCategorySales(categoryItemRows);
    expect(catSales.length).toBe(1);
    expect(catSales[0].quantity_sold).toBe(3);
    expect(catSales[0].revenue).toBe(45);
    expect(catSales[0].profit).toBe(15);
    expect(
      calculateInventoryValuationInt([
        { cost_price_int: 1000, current_stock_int: 25000 },
        { cost_price_int: 500, current_stock_int: 10000 }
      ])
    ).toBe(3000);
  });
});
