import { fromMoneyInt, toMoneyInt } from "../shared/decimal.js";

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
  const result = [];
  for (let index = 0; index < rows.length; index = index + 1) {
    result.push(mapExpenseRow(rows[index]));
  }
  return result;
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

function buildExpenseListQuery(filters) {
  const clauses = [];
  const parameters = {};
  if (filters.category) {
    clauses.push("category = @category");
    parameters.category = filters.category;
  }
  if (filters.created_by) {
    clauses.push("created_by = @created_by");
    parameters.created_by = filters.created_by;
  }
  if (filters.from_date) {
    clauses.push("expense_date >= @from_date");
    parameters.from_date = filters.from_date;
  }
  if (filters.to_date) {
    clauses.push("expense_date <= @to_date");
    parameters.to_date = filters.to_date;
  }

  let query = "SELECT * FROM expenses";
  if (clauses.length > 0) {
    query = query + " WHERE " + clauses.join(" AND ");
  }
  query = query + " ORDER BY expense_date DESC, created_at DESC LIMIT @limit OFFSET @offset";
  parameters.limit = filters.limit || 50;
  parameters.offset = filters.offset || 0;
  return {
    query: query,
    parameters: parameters
  };
}

export function createSqliteExpenseRepository(database) {
  const findByIdStmt = database.prepare("SELECT * FROM expenses WHERE expense_id = ?");
  const insertStmt = database.prepare(`
    INSERT INTO expenses (
      expense_id, amount_int, category, description, expense_date,
      payment_method, shift_id, cash_movement_id, created_by, created_at, updated_at
    ) VALUES (
      @expense_id, @amount_int, @category, @description, @expense_date,
      @payment_method, @shift_id, @cash_movement_id, @created_by, @created_at, @updated_at
    )
  `);
  const updateStmt = database.prepare(`
    UPDATE expenses
    SET amount_int = @amount_int,
        category = @category,
        description = @description,
        expense_date = @expense_date,
        payment_method = @payment_method,
        shift_id = @shift_id,
        cash_movement_id = @cash_movement_id,
        updated_at = @updated_at
    WHERE expense_id = @expense_id
  `);
  const deleteStmt = database.prepare("DELETE FROM expenses WHERE expense_id = ?");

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
