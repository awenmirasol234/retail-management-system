export const CUSTOMER_QUERIES = {
  UPSERT: `
    INSERT INTO customers (
      customer_id,
      full_name,
      phone,
      address,
      credit_limit_int,
      current_balance_int,
      is_active,
      created_at,
      updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(customer_id) DO UPDATE SET
      full_name = excluded.full_name,
      phone = excluded.phone,
      address = excluded.address,
      credit_limit_int = excluded.credit_limit_int,
      current_balance_int = excluded.current_balance_int,
      is_active = excluded.is_active,
      updated_at = excluded.updated_at
  `,
  FIND_BY_ID: `
    SELECT * FROM customers WHERE customer_id = ?
  `,
  LIST_ALL: `
    SELECT * FROM customers ORDER BY full_name ASC
  `,
  SEARCH: `
    SELECT * FROM customers
    WHERE full_name LIKE ? OR phone LIKE ?
    ORDER BY full_name ASC
  `
};

export const CREDIT_TRANSACTION_QUERIES = {
  INSERT: `
    INSERT INTO credit_transactions (
      credit_tx_id,
      customer_id,
      sale_id,
      shift_id,
      type,
      amount_int,
      remarks,
      created_by,
      created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `,
  LIST_BY_CUSTOMER_ID: `
    SELECT * FROM credit_transactions
    WHERE customer_id = ?
    ORDER BY created_at DESC
    LIMIT ?
  `
};
