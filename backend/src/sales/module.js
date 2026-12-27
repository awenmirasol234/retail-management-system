import { createSqliteSalesRepository } from "./sqlite-repo.js";
import {
  createCalculateCartTotalsUseCase,
  createGetSaleUseCase,
  createListSalesUseCase,
  createProcessSaleUseCase
} from "./sale-use-cases.js";
import { createProcessReturnUseCase } from "./return-use-cases.js";
import { createSalesRouter } from "./routes.js";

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
