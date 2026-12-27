import { ROLES } from "../auth/domain.js";
import { requireRole } from "../auth/middleware.js";
import { createSqliteReportsRepository } from "./sqlite-repo.js";
import {
  getCategorySales,
  getDailyBreakdown,
  getReportsSummary,
  getStockMovementReport,
  getTopProducts,
  getTransactionsReport
} from "./use-cases.js";
import { createReportsRouter } from "./routes.js";

export function createReportsRepositories(database) {
  return {
    reportsRepository: createSqliteReportsRepository(database)
  };
}

export function createReportsUseCases(sharedDeps) {
  return {
    getSummary: function (input) { return getReportsSummary(sharedDeps, input); },
    getTopProducts: function (input) { return getTopProducts(sharedDeps, input); },
    getDailyBreakdown: function (input) { return getDailyBreakdown(sharedDeps, input); },
    getCategorySales: function (input) { return getCategorySales(sharedDeps, input); },
    getStockMovementReport: function (input) { return getStockMovementReport(sharedDeps, input); },
    getTransactionsReport: function (input) { return getTransactionsReport(sharedDeps, input); }
  };
}

export function mountReportsRoutes(app, useCases) {
  app.use("/api/reports", requireRole([ROLES.OWNER]));
  app.use("/api", createReportsRouter({ useCases: useCases }));
}
