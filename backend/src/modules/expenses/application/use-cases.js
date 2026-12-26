import { NotFoundError, ValidationError } from "../../../shared/domain/errors.js";
import {
  normalizeOptionalText,
  parseNonNegativeOffset,
  parsePositiveLimit,
  requireNonEmptyText
} from "../../../shared/domain/validation.js";
import { runInUnitOfWork } from "../../../shared/domain/ports.js";
import {
  createExpenseEntity,
  EXPENSE_PAYMENT_METHODS,
  normalizeExpenseFilters
} from "../domain/domain.js";
import {
  CASH_MOVEMENT_TYPES,
  createCashMovementEntity,
  SHIFT_STATUSES
} from "../../shifts/domain/domain.js";

async function requireOpenShift(dependencies, shiftId) {
  if (!shiftId) {
    throw new ValidationError("shift_id is required for cash expenses");
  }
  const shift = await dependencies.shiftRepository.findById(shiftId);
  if (!shift) {
    throw new NotFoundError("Shift not found: " + shiftId);
  }
  if (shift.status !== SHIFT_STATUSES.OPEN) {
    throw new ValidationError("Cannot record a cash expense on a closed shift");
  }
  return shift;
}

function normalizeInput(input) {
  if (!input) {
    return {};
  }
  return input;
}

function isCashPaymentMethod(paymentMethod) {
  if (typeof paymentMethod !== "string") {
    return false;
  }
  return paymentMethod.toUpperCase() === EXPENSE_PAYMENT_METHODS.CASH;
}

async function validateCashExpense(dependencies, paymentMethod, shiftId) {
  if (isCashPaymentMethod(paymentMethod)) {
    await requireOpenShift(dependencies, shiftId);
    return dependencies.idGenerator.nextId();
  }
  return null;
}

async function findExpenseOrThrow(expenseRepository, expenseId) {
  const expense = await expenseRepository.findById(expenseId);
  if (!expense) {
    throw new NotFoundError("Expense not found: " + expenseId);
  }
  return expense;
}

function buildExpenseInput(input, expenseId, cashMovementId, now) {
  return {
    expense_id: expenseId,
    amount: input.amount,
    category: input.category,
    description: input.description,
    expense_date: input.expense_date,
    payment_method: input.payment_method,
    shift_id: input.shift_id,
    cash_movement_id: cashMovementId,
    created_by: input.created_by || "system",
    created_at: now,
    updated_at: now
  };
}

function buildCashMovement(expense, createdAt) {
  return createCashMovementEntity({
    movement_id: expense.cash_movement_id,
    shift_id: expense.shift_id,
    type: CASH_MOVEMENT_TYPES.CASH_OUT,
    amount: expense.amount,
    remarks: "Expense: " + expense.description,
    created_by: expense.created_by,
    created_at: createdAt
  });
}

function buildUpdatedExpenseInput(existing, input, now) {
  return {
    expense_id: existing.expense_id,
    amount: pickUpdatedValue(input.amount, existing.amount),
    category: pickUpdatedValue(input.category, existing.category),
    description: pickUpdatedValue(input.description, existing.description),
    expense_date: pickUpdatedValue(input.expense_date, existing.expense_date),
    payment_method: existing.payment_method,
    shift_id: existing.shift_id,
    cash_movement_id: existing.cash_movement_id,
    created_by: existing.created_by,
    created_at: existing.created_at,
    updated_at: now
  };
}

export function createCreateExpenseUseCase(dependencies) {
  return async function createExpense(input) {
    const safeInput = normalizeInput(input);
    return runInUnitOfWork(dependencies.unitOfWork, async function saveExpense() {
      const now = dependencies.clock.nowIso();
      const cashMovementId = await validateCashExpense(
        dependencies,
        safeInput.payment_method,
        safeInput.shift_id
      );
      const expenseInput = buildExpenseInput(
        safeInput,
        dependencies.idGenerator.nextId(),
        cashMovementId,
        now
      );
      const expense = createExpenseEntity(expenseInput);
      if (expense.payment_method === EXPENSE_PAYMENT_METHODS.CASH) {
        const cashMovement = buildCashMovement(expense, now);
        await dependencies.cashMovementRepository.save(cashMovement);
      }
      await dependencies.expenseRepository.save(expense);
      return expense;
    });
  };
}

export function createUpdateExpenseUseCase(dependencies) {
  return async function updateExpense(input) {
    const safeInput = normalizeInput(input);
    return runInUnitOfWork(dependencies.unitOfWork, async function saveUpdatedExpense() {
      const expenseId = requireNonEmptyText(safeInput.expense_id, "expense_id");
      const existing = await findExpenseOrThrow(dependencies.expenseRepository, expenseId);
      const updatedInput = buildUpdatedExpenseInput(
        existing,
        safeInput,
        dependencies.clock.nowIso()
      );
      const updated = createExpenseEntity(updatedInput);
      if (updated.payment_method === EXPENSE_PAYMENT_METHODS.CASH) {
        await requireOpenShift(dependencies, updated.shift_id);
        const cashMovement = buildCashMovement(updated, existing.created_at);
        await dependencies.cashMovementRepository.update(cashMovement);
      }
      await dependencies.expenseRepository.save(updated);
      return updated;
    });
  };
}

function pickUpdatedValue(value, fallback) {
  if (value === undefined) {
    return fallback;
  }
  return value;
}

export function createDeleteExpenseUseCase(dependencies) {
  return async function deleteExpense(input) {
    const safeInput = normalizeInput(input);
    const expenseId = requireNonEmptyText(safeInput.expense_id, "expense_id");
    return runInUnitOfWork(dependencies.unitOfWork, async function removeExpense() {
      const existing = await findExpenseOrThrow(dependencies.expenseRepository, expenseId);
      if (existing.payment_method === EXPENSE_PAYMENT_METHODS.CASH) {
        await requireOpenShift(dependencies, existing.shift_id);
      }
      await dependencies.expenseRepository.delete(expenseId);
      if (
        existing.payment_method === EXPENSE_PAYMENT_METHODS.CASH &&
        existing.cash_movement_id
      ) {
        await dependencies.cashMovementRepository.delete(existing.cash_movement_id);
      }
      return existing;
    });
  };
}

export function createGetExpenseUseCase(dependencies) {
  return async function getExpense(input) {
    const safeInput = normalizeInput(input);
    const expenseId = requireNonEmptyText(safeInput.expense_id, "expense_id");
    return findExpenseOrThrow(dependencies.expenseRepository, expenseId);
  };
}

export function createListExpensesUseCase(dependencies) {
  return async function listExpenses(input) {
    const safeInput = normalizeInput(input);
    const filters = normalizeExpenseFilters({
      category: safeInput.category,
      created_by: normalizeOptionalText(safeInput.created_by, "created_by"),
      from_date: safeInput.from_date,
      to_date: safeInput.to_date,
      limit: parsePositiveLimit(safeInput.limit, undefined, "limit"),
      offset: parseNonNegativeOffset(safeInput.offset, undefined, "offset")
    });
    return dependencies.expenseRepository.list(filters);
  };
}
