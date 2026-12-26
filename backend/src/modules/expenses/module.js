import { createRequireAuthOrOwnerForWrite } from "../auth/presentation/middleware.js";
import { createSqliteExpenseRepository } from "./infrastructure/sqlite-repo.js";
import {
  createCreateExpenseUseCase,
  createDeleteExpenseUseCase,
  createGetExpenseUseCase,
  createListExpensesUseCase,
  createUpdateExpenseUseCase
} from "./application/use-cases.js";
import { createExpensesRouter } from "./presentation/routes.js";

export const expensesModule = {
  key: "expenses",

  createRepositories(database) {
    return {
      expenseRepository: createSqliteExpenseRepository(database)
    };
  },

  createUseCases(sharedDeps) {
    return {
      createExpense: createCreateExpenseUseCase(sharedDeps),
      updateExpense: createUpdateExpenseUseCase(sharedDeps),
      deleteExpense: createDeleteExpenseUseCase(sharedDeps),
      getExpense: createGetExpenseUseCase(sharedDeps),
      listExpenses: createListExpensesUseCase(sharedDeps)
    };
  },

  mount(app, context) {
    const requireAuthOrOwnerForWrite = createRequireAuthOrOwnerForWrite(context.authMiddleware);
    app.use("/api/expenses", requireAuthOrOwnerForWrite);
    app.use("/api", createExpensesRouter({ useCases: context.useCases }));
  }
};
