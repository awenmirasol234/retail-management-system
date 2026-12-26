import { fromMoneyInt, toMoneyInt } from "../../../shared/domain/decimal.js";
import { mapRows } from "../../../db/sqlite-mapping.js";
import { EXPENSE_QUERIES, buildExpenseListQuery } from "./queries.js";

function mapExpenseRow(row) {
  if (!row) {
    return null;
  }
  return {
    expense_id: row.expense_id,
    amount: fromMoneyInt(row.amount_int),
    category: row.category,
    description: row.description,
    expense_date: row.expense_date,
    payment_method: row.payment_method,
    shift_id: row.shift_id,
    cash_movement_id: row.cash_movement_id,
    created_by: row.created_by,
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

function mapExpenseRows(rows) {
  return mapRows(rows, mapExpenseRow);
}

function buildExpenseValues(expense) {
  return {
    expense_id: expense.expense_id,
    amount_int: toMoneyInt(expense.amount, "amount"),
    category: expense.category,
    description: expense.description,
    expense_date: expense.expense_date,
    payment_method: expense.payment_method,
    shift_id: expense.shift_id,
    cash_movement_id: expense.cash_movement_id,
    created_by: expense.created_by,
    created_at: expense.created_at,
    updated_at: expense.updated_at
  };
}

function buildUpdateValues(values) {
  return {
    expense_id: values.expense_id,
    amount_int: values.amount_int,
    category: values.category,
    description: values.description,
    expense_date: values.expense_date,
    payment_method: values.payment_method,
    shift_id: values.shift_id,
    cash_movement_id: values.cash_movement_id,
    updated_at: values.updated_at
  };
}

export function createSqliteExpenseRepository(database) {
  const findByIdStmt = database.prepare(EXPENSE_QUERIES.FIND_BY_ID);
  const insertStmt = database.prepare(EXPENSE_QUERIES.INSERT);
  const updateStmt = database.prepare(EXPENSE_QUERIES.UPDATE);
  const deleteStmt = database.prepare(EXPENSE_QUERIES.DELETE);
  return {
    async findById(expenseId) {
      return mapExpenseRow(findByIdStmt.get(expenseId));
    },
    async save(expense) {
      const existing = findByIdStmt.get(expense.expense_id);
      const values = buildExpenseValues(expense);
      if (existing) {
        updateStmt.run(buildUpdateValues(values));
      } else {
        insertStmt.run(values);
      }
      return expense;
    },
    async delete(expenseId) {
      deleteStmt.run(expenseId);
    },
    async list(filters) {
      const safeFilters = filters || {};
      const listQuery = buildExpenseListQuery(safeFilters);
      const rows = database.prepare(listQuery.query).all(listQuery.parameters);
      return mapExpenseRows(rows);
    }
  };
}
