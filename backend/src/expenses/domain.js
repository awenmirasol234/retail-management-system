import { fromMoneyInt, toMoneyInt } from "../shared/decimal.js";
import { ValidationError } from "../shared/errors.js";
import { normalizeOptionalText, requireNonEmptyText } from "../shared/validation.js";

export const EXPENSE_CATEGORIES = {
  TRANSPORTATION: "TRANSPORTATION",
  ALLOWANCE: "ALLOWANCE",
  MEALS: "MEALS",
  SUPPLIES: "SUPPLIES",
  OTHER: "OTHER"
};

const VALID_CATEGORIES = new Set(Object.values(EXPENSE_CATEGORIES));

function normalizeCategory(value) {
  const category = requireNonEmptyText(value, "category").toUpperCase();
  if (!VALID_CATEGORIES.has(category)) {
    throw new ValidationError("Invalid expense category: " + value);
  }
  return category;
}

export function normalizeExpenseDate(value, fieldName) {
  const date = requireNonEmptyText(value, fieldName);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new ValidationError(fieldName + " must use YYYY-MM-DD format");
  }
  const parsed = new Date(date + "T00:00:00.000Z");
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== date
  ) {
    throw new ValidationError(fieldName + " must be a valid calendar date");
  }
  return date;
}

export function createExpenseEntity(input) {
  const expenseId = requireNonEmptyText(input.expense_id, "expense_id");
  const amountInt = toMoneyInt(input.amount, "amount");
  if (amountInt <= 0) {
    throw new ValidationError("amount must be greater than zero");
  }
  const description = requireNonEmptyText(input.description, "description");
  const createdBy = requireNonEmptyText(input.created_by, "created_by");

  return {
    expense_id: expenseId,
    amount: fromMoneyInt(amountInt),
    category: normalizeCategory(input.category),
    description: description,
    expense_date: normalizeExpenseDate(input.expense_date, "expense_date"),
    created_by: createdBy,
    created_at: requireNonEmptyText(input.created_at, "created_at"),
    updated_at: requireNonEmptyText(input.updated_at, "updated_at")
  };
}

export function normalizeExpenseFilters(input) {
  const safeInput = input || {};
  let category = null;
  if (safeInput.category !== undefined && safeInput.category !== null) {
    category = normalizeCategory(safeInput.category);
  }
  let createdBy = normalizeOptionalText(safeInput.created_by, "created_by");
  let fromDate = null;
  if (safeInput.from_date !== undefined && safeInput.from_date !== null) {
    fromDate = normalizeExpenseDate(safeInput.from_date, "from_date");
  }
  let toDate = null;
  if (safeInput.to_date !== undefined && safeInput.to_date !== null) {
    toDate = normalizeExpenseDate(safeInput.to_date, "to_date");
  }
  if (fromDate !== null && toDate !== null && fromDate > toDate) {
    throw new ValidationError("from_date cannot be later than to_date");
  }

  return {
    category: category,
    created_by: createdBy,
    from_date: fromDate,
    to_date: toDate,
    limit: safeInput.limit,
    offset: safeInput.offset
  };
}
