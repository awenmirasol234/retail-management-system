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
    created_by: row.created_by,
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

export function createSqliteExpenseRepository(database) {
  const findByIdStmt = database.prepare("SELECT * FROM expenses WHERE expense_id = ?");
  const insertStmt = database.prepare(`
    INSERT INTO expenses (
      expense_id, amount_int, category, description, expense_date,
      created_by, created_at, updated_at
    ) VALUES (
      @expense_id, @amount_int, @category, @description, @expense_date,
      @created_by, @created_at, @updated_at
    )
  `);
  const updateStmt = database.prepare(`
    UPDATE expenses
    SET amount_int = @amount_int,
        category = @category,
        description = @description,
        expense_date = @expense_date,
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
      const values = {
        expense_id: expense.expense_id,
        amount_int: toMoneyInt(expense.amount, "amount"),
        category: expense.category,
        description: expense.description,
        expense_date: expense.expense_date,
        created_by: expense.created_by,
        created_at: expense.created_at,
        updated_at: expense.updated_at
      };
      if (existing) {
        updateStmt.run({
          expense_id: values.expense_id,
          amount_int: values.amount_int,
          category: values.category,
          description: values.description,
          expense_date: values.expense_date,
          updated_at: values.updated_at
        });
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
      const clauses = [];
      const parameters = {};
      if (safeFilters.category) {
        clauses.push("category = @category");
        parameters.category = safeFilters.category;
      }
      if (safeFilters.created_by) {
        clauses.push("created_by = @created_by");
        parameters.created_by = safeFilters.created_by;
      }
      if (safeFilters.from_date) {
        clauses.push("expense_date >= @from_date");
        parameters.from_date = safeFilters.from_date;
      }
      if (safeFilters.to_date) {
        clauses.push("expense_date <= @to_date");
        parameters.to_date = safeFilters.to_date;
      }

      let query = "SELECT * FROM expenses";
      if (clauses.length > 0) {
        query = query + " WHERE " + clauses.join(" AND ");
      }
      query = query + " ORDER BY expense_date DESC, created_at DESC LIMIT @limit OFFSET @offset";
      parameters.limit = safeFilters.limit || 50;
      parameters.offset = safeFilters.offset || 0;

      const rows = database.prepare(query).all(parameters);
      const result = [];
      for (let index = 0; index < rows.length; index = index + 1) {
        result.push(mapExpenseRow(rows[index]));
      }
      return result;
    }
  };
}
