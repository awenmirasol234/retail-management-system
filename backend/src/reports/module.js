import { ROLES } from "../auth/domain.js";
import { createSqliteReportsRepository } from "./sqlite-repo.js";
import {
  createGetCategorySalesUseCase,
  createGetDailyBreakdownUseCase,
  createGetReportsSummaryUseCase,
  createGetStockMovementReportUseCase,
  createGetTopProductsUseCase,
  createGetTransactionsReportUseCase
} from "./use-cases.js";
import { createReportsRouter } from "./routes.js";

export const reportsModule = {
  key: "reports",

  createRepositories(database) {
    return {
      reportsRepository: createSqliteReportsRepository(database)
    };
  },

  createUseCases(sharedDeps) {
    return {
      getSummary: createGetReportsSummaryUseCase(sharedDeps),
      getTopProducts: createGetTopProductsUseCase(sharedDeps),
      getDailyBreakdown: createGetDailyBreakdownUseCase(sharedDeps),
      getCategorySales: createGetCategorySalesUseCase(sharedDeps),
      getStockMovementReport: createGetStockMovementReportUseCase(sharedDeps),
      getTransactionsReport: createGetTransactionsReportUseCase(sharedDeps)
    };
  },

  mount(app, context) {
    app.use("/api/reports", context.authMiddleware.requireRole([ROLES.OWNER]));
    app.use("/api", createReportsRouter({ useCases: context.useCases }));
  }
};
