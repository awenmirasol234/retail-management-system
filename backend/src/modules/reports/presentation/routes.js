import express from "express";
import { normalizeOptionalQueryText, parsePositiveLimit } from "../../../shared/domain/validation.js";

function validatedReportQuery(query) {
  return {
    from: normalizeOptionalQueryText(query.from, "from"),
    to: normalizeOptionalQueryText(query.to, "to"),
    limit: parsePositiveLimit(query.limit, undefined, "limit")
  };
}

function createReportHandler(useCases, useCaseName) {
  return async function handleReport(request, response) {
    const input = validatedReportQuery(request.query);
    const result = await useCases[useCaseName](input);
    response.json({ data: result });
  };
}

export function createReportsRouter(dependencies) {
  const router = express.Router();

  router.get("/reports/summary", createReportHandler(dependencies.useCases, "getSummary"));
  router.get(
    "/reports/top-products",
    createReportHandler(dependencies.useCases, "getTopProducts")
  );
  router.get("/reports/daily", createReportHandler(dependencies.useCases, "getDailyBreakdown"));
  router.get(
    "/reports/categories",
    createReportHandler(dependencies.useCases, "getCategorySales")
  );
  router.get(
    "/reports/stock-movements",
    createReportHandler(dependencies.useCases, "getStockMovementReport")
  );
  router.get(
    "/reports/transactions",
    createReportHandler(dependencies.useCases, "getTransactionsReport")
  );

  return router;
}
