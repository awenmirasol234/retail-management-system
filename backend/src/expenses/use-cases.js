import { NotFoundError } from "../shared/errors.js";
import {
  normalizeOptionalText,
  parseNonNegativeOffset,
  parsePositiveLimit,
  requireNonEmptyText
} from "../shared/validation.js";
import { runInUnitOfWork } from "../shared/ports.js";
import { createExpenseEntity, normalizeExpenseFilters } from "./domain.js";

export function createCreateExpenseUseCase(dependencies) {
  return async function createExpense(input) {
    const safeInput = input || {};
    return runInUnitOfWork(dependencies.unitOfWork, async function saveExpense() {
      const now = dependencies.clock.nowIso();
      const expense = createExpenseEntity({
        expense_id: dependencies.idGenerator.nextId(),
        amount: safeInput.amount,
        category: safeInput.category,
        description: safeInput.description,
        expense_date: safeInput.expense_date,
        created_by: safeInput.created_by || "system",
        created_at: now,
        updated_at: now
      });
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
        created_by: existing.created_by,
        created_at: existing.created_at,
        updated_at: dependencies.clock.nowIso()
      });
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
      await dependencies.expenseRepository.delete(expenseId);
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
