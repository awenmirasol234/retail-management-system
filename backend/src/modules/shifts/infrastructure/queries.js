export const SHIFT_QUERIES = {
  INSERT: `
    INSERT INTO cashier_shifts (
      shift_id, user_id, opened_at, closed_at,
      opening_cash_int, expected_cash_int, actual_cash_int, variance_int,
      notes, status
    ) VALUES (
      @shift_id, @user_id, @opened_at, @closed_at,
      @opening_cash_int, @expected_cash_int, @actual_cash_int, @variance_int,
      @notes, @status
    )
  `,
  UPDATE: `
    UPDATE cashier_shifts
    SET closed_at = @closed_at,
        expected_cash_int = @expected_cash_int,
        actual_cash_int = @actual_cash_int,
        variance_int = @variance_int,
        notes = @notes,
        status = @status
    WHERE shift_id = @shift_id
  `,
  FIND_BY_ID: `
    SELECT * FROM cashier_shifts WHERE shift_id = ?
  `,
  FIND_ACTIVE_BY_USER: `
    SELECT * FROM cashier_shifts
    WHERE user_id = ? AND status = 'OPEN'
    ORDER BY opened_at DESC
    LIMIT 1
  `,
  SALES_TOTAL: `
    SELECT COALESCE(SUM(cash_amount_int), 0) AS total
    FROM sales_transactions
    WHERE shift_id = ? AND status = 'COMPLETED'
  `,
  UTANG_TOTAL: `
    SELECT COALESCE(SUM(amount_int), 0) AS total
    FROM credit_transactions
    WHERE shift_id = ? AND type = 'PAYMENT'
  `,
  CASH_IN_TOTAL: `
    SELECT COALESCE(SUM(amount_int), 0) AS total
    FROM cash_movements
    WHERE shift_id = ? AND type = 'CASH_IN'
  `,
  CASH_OUT_TOTAL: `
    SELECT COALESCE(SUM(amount_int), 0) AS total
    FROM cash_movements
    WHERE shift_id = ? AND type = 'CASH_OUT'
  `,
  REFUND_TOTAL: `
    SELECT COALESCE(SUM(cash_refund_amount_int), 0) AS total
    FROM sales_returns
    WHERE shift_id = ?
  `,
  LIST_BY_USER_AND_STATUS: `
    SELECT * FROM cashier_shifts
    WHERE user_id = ? AND status = ?
    ORDER BY opened_at DESC
    LIMIT ? OFFSET ?
  `,
  LIST_BY_USER: `
    SELECT * FROM cashier_shifts
    WHERE user_id = ?
    ORDER BY opened_at DESC
    LIMIT ? OFFSET ?
  `,
  LIST_BY_STATUS: `
    SELECT * FROM cashier_shifts
    WHERE status = ?
    ORDER BY opened_at DESC
    LIMIT ? OFFSET ?
  `,
  LIST_ALL: `
    SELECT * FROM cashier_shifts
    ORDER BY opened_at DESC
    LIMIT ? OFFSET ?
  `
};

export const CASH_MOVEMENT_QUERIES = {
  INSERT: `
    INSERT INTO cash_movements (
      movement_id, shift_id, type, amount_int, remarks, created_by, created_at
    ) VALUES (
      @movement_id, @shift_id, @type, @amount_int, @remarks, @created_by, @created_at
    )
  `,
  LIST_BY_SHIFT: `
    SELECT * FROM cash_movements
    WHERE shift_id = ?
    ORDER BY created_at ASC
  `,
  UPDATE: `
    UPDATE cash_movements
    SET amount_int = @amount_int,
        remarks = @remarks
    WHERE movement_id = @movement_id
  `,
  DELETE: "DELETE FROM cash_movements WHERE movement_id = ?"
};
