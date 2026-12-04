import { NotFoundError, ValidationError } from "../shared/errors.js";
import {
  normalizeOptionalText,
  parseNonNegativeOffset,
  parsePositiveLimit,
  requireNonEmptyText
} from "../shared/validation.js";
import { runInUnitOfWork } from "../shared/ports.js";
import {
  createExpenseEntity,
  EXPENSE_PAYMENT_METHODS,
  normalizeExpenseFilters
} from "./domain.js";
import {
  CASH_MOVEMENT_TYPES,
  createCashMovementEntity,
  SHIFT_STATUSES
} from "../shifts/domain.js";

async function requireOpenShift(dependencies, shiftId) {
  const shift = await dependencies.shiftRepository.findById(shiftId);
  if (!shift) {
    throw new NotFoundError("Shift not found: " + shiftId);
  }
  if (shift.status !== SHIFT_STATUSES.OPEN) {
    throw new ValidationError("Cannot record a cash expense on a closed shift");
  }
  return shift;
}

export function createCreateExpenseUseCase(dependencies) {
  return async function createExpense(input) {
    const safeInput = input || {};
    return runInUnitOfWork(dependencies.unitOfWork, async function saveExpense() {
      const now = dependencies.clock.nowIso();
      const paymentMethod = safeInput.payment_method;
      let shiftId = safeInput.shift_id;
      if (
        paymentMethod === EXPENSE_PAYMENT_METHODS.CASH ||
        (typeof paymentMethod === "string" &&
          paymentMethod.toUpperCase() === EXPENSE_PAYMENT_METHODS.CASH)
      ) {
        await requireOpenShift(dependencies, shiftId);
      }
      let cashMovementId = null;
      if (
        paymentMethod === EXPENSE_PAYMENT_METHODS.CASH ||
        (typeof paymentMethod === "string" &&
          paymentMethod.toUpperCase() === EXPENSE_PAYMENT_METHODS.CASH)
      ) {
        cashMovementId = dependencies.idGenerator.nextId();
      }
      const expense = createExpenseEntity({
        expense_id: dependencies.idGenerator.nextId(),
        amount: safeInput.amount,
        category: safeInput.category,
        description: safeInput.description,
        expense_date: safeInput.expense_date,
        payment_method: paymentMethod,
        shift_id: shiftId,
        cash_movement_id: cashMovementId,
        created_by: safeInput.created_by || "system",
        created_at: now,
        updated_at: now
      });
      if (expense.payment_method === EXPENSE_PAYMENT_METHODS.CASH) {
        const cashMovement = createCashMovementEntity({
          movement_id: cashMovementId,
          shift_id: expense.shift_id,
          type: CASH_MOVEMENT_TYPES.CASH_OUT,
          amount: expense.amount,
          remarks: "Expense: " + expense.description,
          created_by: expense.created_by,
          created_at: now
        });
        await dependencies.cashMovementRepository.save(cashMovement);
      }
      await dependencies.expenseRepository.save(expense);
      return expense;
    });
  };
}

export function createUpdateExpenseUseCase(dependencies) {
  return async function updateExpense(input) {
    const safeInput = input || {};
    return runInUnitOfWork(dependencies.unitOfWork, async function saveUpdatedExpense() {
      const expenseId = requireNonEmptyText(safeInput.expense_id, "expense_id");
      const existing = await dependencies.expenseRepository.findById(expenseId);
      if (!existing) {
        throw new NotFoundError("Expense not found: " + expenseId);
      }
      const updated = createExpenseEntity({
        expense_id: existing.expense_id,
        amount: pickUpdatedValue(safeInput.amount, existing.amount),
        category: pickUpdatedValue(safeInput.category, existing.category),
        description: pickUpdatedValue(safeInput.description, existing.description),
        expense_date: pickUpdatedValue(safeInput.expense_date, existing.expense_date),
        payment_method: existing.payment_method,
        shift_id: existing.shift_id,
        cash_movement_id: existing.cash_movement_id,
        created_by: existing.created_by,
        created_at: existing.created_at,
        updated_at: dependencies.clock.nowIso()
      });
      if (updated.payment_method === EXPENSE_PAYMENT_METHODS.CASH) {
        await requireOpenShift(dependencies, updated.shift_id);
        const cashMovement = createCashMovementEntity({
          movement_id: updated.cash_movement_id,
          shift_id: updated.shift_id,
          type: CASH_MOVEMENT_TYPES.CASH_OUT,
          amount: updated.amount,
          remarks: "Expense: " + updated.description,
          created_by: updated.created_by,
          created_at: existing.created_at
        });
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
    const safeInput = input || {};
    const expenseId = requireNonEmptyText(safeInput.expense_id, "expense_id");
    return runInUnitOfWork(dependencies.unitOfWork, async function removeExpense() {
      const existing = await dependencies.expenseRepository.findById(expenseId);
      if (!existing) {
        throw new NotFoundError("Expense not found: " + expenseId);
      }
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
    const safeInput = input || {};
    const expenseId = requireNonEmptyText(safeInput.expense_id, "expense_id");
    const expense = await dependencies.expenseRepository.findById(expenseId);
    if (!expense) {
      throw new NotFoundError("Expense not found: " + expenseId);
    }
    return expense;
  };
}

export function createListExpensesUseCase(dependencies) {
  return async function listExpenses(input) {
    const safeInput = input || {};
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
