import { REPORT_QUERIES } from "./queries.js";

function getSalesItemsInRange(statement, fromDate, toDate) {
  return statement.all(
    fromDate,
    toDate,
    fromDate,
    toDate,
    fromDate,
    toDate,
    fromDate,
    toDate
  );
}

export function createSqliteReportsRepository(database) {
  const salesSummaryStmt = database.prepare(REPORT_QUERIES.SALES_SUMMARY);
  const returnsSummaryStmt = database.prepare(REPORT_QUERIES.RETURNS_SUMMARY);
  const salesItemsInRangeStmt = database.prepare(REPORT_QUERIES.SALES_ITEMS_IN_RANGE);
  const stockMovementsStmt = database.prepare(REPORT_QUERIES.STOCK_MOVEMENTS);
  const detailedTransactionsStmt = database.prepare(REPORT_QUERIES.DETAILED_TRANSACTIONS);
  const dailySalesStmt = database.prepare(REPORT_QUERIES.DAILY_SALES);
  const activeProductsStmt = database.prepare(REPORT_QUERIES.ACTIVE_PRODUCTS);

  return {
    async getSummaryRows(fromDate, toDate) {
      return {
        sales: salesSummaryStmt.get(fromDate, toDate),
        returns: returnsSummaryStmt.get(fromDate, toDate),
        items: getSalesItemsInRange(salesItemsInRangeStmt, fromDate, toDate),
        products: activeProductsStmt.all()
      };
    },

    async getSalesItems(fromDate, toDate) {
      return getSalesItemsInRange(salesItemsInRangeStmt, fromDate, toDate);
    },

    async getDailySalesRows(fromDate, toDate) {
      return dailySalesStmt.all(fromDate, toDate, fromDate, toDate);
    },

    async getStockMovementRows(fromDate, toDate) {
      return stockMovementsStmt.all(fromDate, toDate);
    },

    async getTransactionRows(fromDate, toDate) {
      return detailedTransactionsStmt.all(fromDate, toDate);
    }
  };
}
