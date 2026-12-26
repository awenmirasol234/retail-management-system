import express from "express";
import { EXPENSE_CATEGORIES } from "../domain/domain.js";
import {
  normalizeOptionalQueryText,
  parseNonNegativeOffset,
  parsePositiveLimit,
  requireObjectBody,
  requireRouteParam
} from "../../../shared/domain/validation.js";
import { getRequestActor } from "../../auth/presentation/middleware.js";

export function createExpensesRouter(dependencies) {
  const router = express.Router();

  router.get("/expenses", async function listExpenses(request, response) {
    const expenses = await dependencies.useCases.listExpenses({
      category: normalizeOptionalQueryText(request.query.category, "category"),
      created_by: normalizeOptionalQueryText(request.query.created_by, "created_by"),
      from_date: normalizeOptionalQueryText(request.query.from_date, "from_date"),
      to_date: normalizeOptionalQueryText(request.query.to_date, "to_date"),
      limit: parsePositiveLimit(request.query.limit, undefined, "limit"),
      offset: parseNonNegativeOffset(request.query.offset, undefined, "offset")
    });
    response.json({ data: expenses });
  });

  router.post("/expenses", async function createExpense(request, response) {
    const body = requireObjectBody(request.body);
    const createdBy = getRequestActor(request, body.created_by || "system").created_by;
    const expense = await dependencies.useCases.createExpense(
      Object.assign({}, body, { created_by: createdBy })
    );
    response.status(201).json({ data: expense });
  });

  router.get("/expenses/categories", function listExpenseCategories(request, response) {
    response.json({ data: Object.values(EXPENSE_CATEGORIES) });
  });

  router.get("/expenses/:expenseId", async function getExpense(request, response) {
    const expense = await dependencies.useCases.getExpense({
      expense_id: requireRouteParam(request.params, "expenseId")
    });
    response.json({ data: expense });
  });

  router.patch("/expenses/:expenseId", async function updateExpense(request, response) {
    const payload = Object.assign({}, requireObjectBody(request.body), {
      expense_id: requireRouteParam(request.params, "expenseId")
    });
    const expense = await dependencies.useCases.updateExpense(payload);
    response.json({ data: expense });
  });

  router.delete("/expenses/:expenseId", async function deleteExpense(request, response) {
    const expense = await dependencies.useCases.deleteExpense({
      expense_id: requireRouteParam(request.params, "expenseId")
    });
    response.json({ data: expense });
  });

  return router;
}
