import { requireAuth } from "../auth/middleware.js";
import { createSqliteSalesRepository } from "./sqlite-repo.js";
import {
  calculateCartTotals,
  getSale,
  listSales,
  processSale
} from "./sale-use-cases.js";
import { processReturn } from "./return-use-cases.js";
import { createSalesRouter } from "./routes.js";

export function createSalesRepositories(database) {
  return {
    salesRepository: createSqliteSalesRepository(database)
  };
}

export function createSalesUseCases(sharedDeps) {
  return {
    calculateCartTotals: function (input) { return calculateCartTotals(sharedDeps, input); },
    processSale: function (input) { return processSale(sharedDeps, input); },
    processReturn: function (input) { return processReturn(sharedDeps, input); },
    listSales: function (input) { return listSales(sharedDeps, input); },
    getSale: function (input) { return getSale(sharedDeps, input); }
  };
}

export function mountSalesRoutes(app, useCases) {
  app.use("/api/sales", requireAuth);
  app.use("/api", createSalesRouter({ useCases: useCases }));
}
