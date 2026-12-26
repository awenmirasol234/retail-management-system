import { createSqliteSalesRepository } from "./infrastructure/sqlite-repo.js";
import {
  createCalculateCartTotalsUseCase,
  createGetSaleUseCase,
  createListSalesUseCase,
  createProcessSaleUseCase
} from "./application/sale-use-cases.js";
import { createProcessReturnUseCase } from "./application/return-use-cases.js";
import { createSalesRouter } from "./presentation/routes.js";

export const salesModule = {
  key: "sales",

  createRepositories(database) {
    return {
      salesRepository: createSqliteSalesRepository(database)
    };
  },

  createUseCases(sharedDeps) {
    return {
      calculateCartTotals: createCalculateCartTotalsUseCase(sharedDeps),
      processSale: createProcessSaleUseCase(sharedDeps),
      processReturn: createProcessReturnUseCase(sharedDeps),
      listSales: createListSalesUseCase(sharedDeps),
      getSale: createGetSaleUseCase(sharedDeps)
    };
  },

  mount(app, context) {
    app.use("/api/sales", context.authMiddleware.requireAuth);
    app.use("/api", createSalesRouter({ useCases: context.useCases }));
  }
};
