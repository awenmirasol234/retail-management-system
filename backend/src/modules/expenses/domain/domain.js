import { fromMoneyInt, toMoneyInt } from "../../../shared/domain/decimal.js";
import { ValidationError } from "../../../shared/domain/errors.js";
import { normalizeOptionalText, requireNonEmptyText } from "../../../shared/domain/validation.js";

export const EXPENSE_CATEGORIES = {
  TRANSPORTATION: "TRANSPORTATION",
  ALLOWANCE: "ALLOWANCE",
  MEALS: "MEALS",
  SUPPLIES: "SUPPLIES",
  OTHER: "OTHER"
};

export const EXPENSE_PAYMENT_METHODS = {
  CASH: "CASH",
  BANK: "BANK",
  PERSONAL: "PERSONAL",
  OTHER: "OTHER"
};

const VALID_CATEGORIES = new Set(Object.values(EXPENSE_CATEGORIES));
const VALID_PAYMENT_METHODS = new Set(Object.values(EXPENSE_PAYMENT_METHODS));

function normalizeCategory(value) {
  const category = requireNonEmptyText(value, "category").toUpperCase();
  if (!VALID_CATEGORIES.has(category)) {
    throw new ValidationError("Invalid expense category: " + value);
  }
  return category;
}

function normalizePaymentMethod(value) {
  let rawValue = value;
  if (rawValue === undefined || rawValue === null) {
    rawValue = EXPENSE_PAYMENT_METHODS.OTHER;
  }
  const paymentMethod = requireNonEmptyText(rawValue, "payment_method").toUpperCase();
  if (!VALID_PAYMENT_METHODS.has(paymentMethod)) {
    throw new ValidationError("Invalid expense payment_method: " + value);
  }
  return paymentMethod;
}

function validateAmount(value) {
  const amountInt = toMoneyInt(value, "amount");
  if (amountInt <= 0) {
    throw new ValidationError("amount must be greater than zero");
  }
  return fromMoneyInt(amountInt);
}

function validateShiftRules(paymentMethod, shiftId) {
  if (paymentMethod === EXPENSE_PAYMENT_METHODS.CASH && shiftId === null) {
    throw new ValidationError("shift_id is required for cash expenses");
  }
  if (paymentMethod !== EXPENSE_PAYMENT_METHODS.CASH && shiftId !== null) {
    throw new ValidationError("shift_id is only allowed for cash expenses");
  }
}

function normalizeExpenseDate(value, fieldName) {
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
  const description = requireNonEmptyText(input.description, "description");
  const createdBy = requireNonEmptyText(input.created_by, "created_by");
  const amount = validateAmount(input.amount);
  const paymentMethod = normalizePaymentMethod(input.payment_method);
  const shiftId = normalizeOptionalText(input.shift_id, "shift_id");
  const cashMovementId = normalizeOptionalText(input.cash_movement_id, "cash_movement_id");
  validateShiftRules(paymentMethod, shiftId);

  return {
    expense_id: expenseId,
    amount: amount,
    category: normalizeCategory(input.category),
    description: description,
    expense_date: normalizeExpenseDate(input.expense_date, "expense_date"),
    payment_method: paymentMethod,
    shift_id: shiftId,
    cash_movement_id: cashMovementId,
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
