import { requireAuth } from "../auth/middleware.js";
import { requireFeature } from "../shared/features.js";
import {
  createSqliteCreditTransactionRepository,
  createSqliteCustomerRepository
} from "./sqlite-repo.js";
import {
  createCustomer,
  getCustomer,
  listCreditTransactions,
  listCustomers,
  recordPayment,
  updateCustomer
} from "./use-cases.js";
import { createCreditRouter } from "./routes.js";

export function createCreditRepositories(database) {
  return {
    customerRepository: createSqliteCustomerRepository(database),
    creditTransactionRepository: createSqliteCreditTransactionRepository(database)
  };
}

export function createCreditUseCases(sharedDeps) {
  return {
    createCustomer: function (input) { return createCustomer(sharedDeps, input); },
    updateCustomer: function (input) { return updateCustomer(sharedDeps, input); },
    getCustomer: function (input) { return getCustomer(sharedDeps, input); },
    listCustomers: function (input) { return listCustomers(sharedDeps, input); },
    recordPayment: function (input) { return recordPayment(sharedDeps, input); },
    listCreditTransactions: function (input) { return listCreditTransactions(sharedDeps, input); }
  };
}

export function mountCreditRoutes(app, context) {
  app.use("/api/customers", requireFeature(context.features, "customerCredit"));
  app.use("/api/customers", requireAuth);
  app.use("/api", createCreditRouter({ useCases: context.useCases }));
}
