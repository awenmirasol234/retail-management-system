import { requireFeature } from "../shared/features.js";
import {
  createSqliteCreditTransactionRepository,
  createSqliteCustomerRepository
} from "./sqlite-repo.js";
import {
  createCreateCustomerUseCase,
  createGetCustomerUseCase,
  createListCreditTransactionsUseCase,
  createListCustomersUseCase,
  createRecordPaymentUseCase,
  createUpdateCustomerUseCase
} from "./use-cases.js";
import { createCreditRouter } from "./routes.js";

export const creditModule = {
  key: "credit",

  createRepositories(database) {
    return {
      customerRepository: createSqliteCustomerRepository(database),
      creditTransactionRepository: createSqliteCreditTransactionRepository(database)
    };
  },

  createUseCases(sharedDeps) {
    return {
      createCustomer: createCreateCustomerUseCase(sharedDeps),
      updateCustomer: createUpdateCustomerUseCase(sharedDeps),
      getCustomer: createGetCustomerUseCase(sharedDeps),
      listCustomers: createListCustomersUseCase(sharedDeps),
      recordPayment: createRecordPaymentUseCase(sharedDeps),
      listCreditTransactions: createListCreditTransactionsUseCase(sharedDeps)
    };
  },

  mount(app, context) {
    app.use("/api/customers", requireFeature(context.features, "customerCredit"));
    app.use("/api/customers", context.authMiddleware.requireAuth);
    app.use("/api", createCreditRouter({ useCases: context.useCases }));
  }
};
