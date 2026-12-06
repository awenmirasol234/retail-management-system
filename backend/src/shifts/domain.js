import { ValidationError } from "../shared/errors.js";
import { fromMoneyInt, toMoneyInt } from "../shared/decimal.js";
import { normalizeOptionalText, requireNonEmptyText } from "../shared/validation.js";

export const SHIFT_STATUSES = {
  OPEN: "OPEN",
  CLOSED: "CLOSED"
};

export const CASH_MOVEMENT_TYPES = {
  CASH_IN: "CASH_IN",
  CASH_OUT: "CASH_OUT"
};

export function validateShiftStatus(status) {
  if (status !== SHIFT_STATUSES.OPEN && status !== SHIFT_STATUSES.CLOSED) {
    throw new ValidationError("Invalid shift status: " + status);
  }
  return status;
}

export function validateCashMovementType(type) {
  if (type !== CASH_MOVEMENT_TYPES.CASH_IN && type !== CASH_MOVEMENT_TYPES.CASH_OUT) {
    throw new ValidationError("Invalid cash movement type: " + type);
  }
  return type;
}

export function validateOpeningCash(value) {
  const amountInt = toMoneyInt(value, "opening_cash");
  if (amountInt < 0) {
    throw new ValidationError("opening_cash cannot be negative");
  }
  return fromMoneyInt(amountInt);
}

export function validateActualCash(value) {
  const amountInt = toMoneyInt(value, "actual_cash");
  if (amountInt < 0) {
    throw new ValidationError("actual_cash cannot be negative");
  }
  return fromMoneyInt(amountInt);
}

export function validateMovementAmount(value) {
  const amountInt = toMoneyInt(value, "amount");
  if (amountInt <= 0) {
    throw new ValidationError("amount must be greater than zero");
  }
  return fromMoneyInt(amountInt);
}

function readTotal(totals, fieldName) {
  const value = totals[fieldName];
  if (value === undefined || value === null) {
    return 0;
  }
  return value;
}

function readOptionalMoney(value, fieldName) {
  if (value === null || value === undefined) {
    return null;
  }
  return fromMoneyInt(toMoneyInt(value, fieldName));
}

export function calculateExpectedCash(totals) {
  const safeTotals = totals || {};
  const openingInt = toMoneyInt(readTotal(safeTotals, "opening_cash"), "opening_cash");
  const salesInt = toMoneyInt(readTotal(safeTotals, "cash_sales"), "cash_sales");
  const utangInt = toMoneyInt(
    readTotal(safeTotals, "cash_utang_payments"),
    "cash_utang_payments"
  );
  const inInt = toMoneyInt(readTotal(safeTotals, "cash_in"), "cash_in");
  const outInt = toMoneyInt(readTotal(safeTotals, "cash_out"), "cash_out");
  const refundsInt = toMoneyInt(readTotal(safeTotals, "cash_refunds"), "cash_refunds");

  const expectedInt = openingInt + salesInt + utangInt + inInt - outInt - refundsInt;
  return fromMoneyInt(expectedInt);
}

export function calculateVariance(actualCash, expectedCash) {
  const actualInt = toMoneyInt(actualCash, "actual_cash");
  const expectedInt = toMoneyInt(expectedCash, "expected_cash");
  const varianceInt = actualInt - expectedInt;
  return fromMoneyInt(varianceInt);
}

export function createCashierShiftEntity(input) {
  const shiftId = requireNonEmptyText(input.shift_id, "shift_id");
  const userId = requireNonEmptyText(input.user_id, "user_id");
  const openedAt = requireNonEmptyText(input.opened_at, "opened_at");
  const closedAt = normalizeOptionalText(input.closed_at, "closed_at");
  const openingCash = validateOpeningCash(input.opening_cash);

  const expectedCash = readOptionalMoney(input.expected_cash, "expected_cash");
  let actualCash = null;
  if (input.actual_cash !== null && input.actual_cash !== undefined) {
    actualCash = validateActualCash(input.actual_cash);
  }
  const variance = readOptionalMoney(input.variance, "variance");

  const notes = normalizeOptionalText(input.notes, "notes");
  let status = SHIFT_STATUSES.OPEN;
  if (input.status) {
    status = validateShiftStatus(input.status);
  }

  return {
    shift_id: shiftId,
    user_id: userId,
    opened_at: openedAt,
    closed_at: closedAt,
    opening_cash: openingCash,
    expected_cash: expectedCash,
    actual_cash: actualCash,
    variance: variance,
    notes: notes,
    status: status
  };
}

export function createCashMovementEntity(input) {
  const movementId = requireNonEmptyText(input.movement_id, "movement_id");
  const shiftId = requireNonEmptyText(input.shift_id, "shift_id");
  const type = validateCashMovementType(input.type);
  const amount = validateMovementAmount(input.amount);
  const remarks = requireNonEmptyText(input.remarks, "remarks");
  const createdBy = requireNonEmptyText(input.created_by, "created_by");
  const createdAt = requireNonEmptyText(input.created_at, "created_at");

  return {
    movement_id: movementId,
    shift_id: shiftId,
    type: type,
    amount: amount,
    remarks: remarks,
    created_by: createdBy,
    created_at: createdAt
  };
}
