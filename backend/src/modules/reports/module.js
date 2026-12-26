import { ROLES } from "../auth/domain/domain.js";
import { createSqliteReportsRepository } from "./infrastructure/sqlite-repo.js";
import {
  createGetCategorySalesUseCase,
  createGetDailyBreakdownUseCase,
  createGetReportsSummaryUseCase,
  createGetStockMovementReportUseCase,
  createGetTopProductsUseCase,
  createGetTransactionsReportUseCase
} from "./application/use-cases.js";
import { createReportsRouter } from "./presentation/routes.js";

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
