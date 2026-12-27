export const EXPENSE_QUERIES = {
  FIND_BY_ID: "SELECT * FROM expenses WHERE expense_id = ?",
  INSERT: `
    INSERT INTO expenses (
      expense_id, amount_int, category, description, expense_date,
      payment_method, shift_id, cash_movement_id, created_by, created_at, updated_at
    ) VALUES (
      @expense_id, @amount_int, @category, @description, @expense_date,
      @payment_method, @shift_id, @cash_movement_id, @created_by, @created_at, @updated_at
    )
  `,
  UPDATE: `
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
  `,
  DELETE: "DELETE FROM expenses WHERE expense_id = ?"
};

export function buildExpenseListQuery(filters) {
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
