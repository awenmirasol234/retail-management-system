import { requireAuthOrOwnerForWrite } from "../auth/middleware.js";
import { createSqliteExpenseRepository } from "./sqlite-repo.js";
import {
  createExpense,
  deleteExpense,
  getExpense,
  listExpenses,
  updateExpense
} from "./use-cases.js";
import { createExpensesRouter } from "./routes.js";

export function createExpensesRepositories(database) {
  return {
    expenseRepository: createSqliteExpenseRepository(database)
  };
}

export function createExpensesUseCases(sharedDeps) {
  return {
    createExpense: function (input) { return createExpense(sharedDeps, input); },
    updateExpense: function (input) { return updateExpense(sharedDeps, input); },
    deleteExpense: function (input) { return deleteExpense(sharedDeps, input); },
    getExpense: function (input) { return getExpense(sharedDeps, input); },
    listExpenses: function (input) { return listExpenses(sharedDeps, input); }
  };
}

export function mountExpensesRoutes(app, useCases) {
  app.use("/api/expenses", requireAuthOrOwnerForWrite);
  app.use("/api", createExpensesRouter({ useCases: useCases }));
}
