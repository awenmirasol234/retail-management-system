export const SALES_QUERIES = {
  UPSERT_RECEIPT_SEQUENCE: `
    INSERT INTO receipt_sequences (business_date, last_sequence)
    VALUES (?, 1)
    ON CONFLICT(business_date) DO UPDATE SET last_sequence = last_sequence + 1
    RETURNING last_sequence
  `,
  INSERT_SALE: `
    INSERT INTO sales_transactions (
      sale_id, receipt_number, shift_id, customer_id, payment_method,
      subtotal_amount_int, discount_amount_int, total_amount_int,
      cash_amount_int, credit_amount_int, amount_paid_int, change_amount_int,
      status, created_by, created_at
    ) VALUES (
      @sale_id, @receipt_number, @shift_id, @customer_id, @payment_method,
      @subtotal_amount_int, @discount_amount_int, @total_amount_int,
      @cash_amount_int, @credit_amount_int, @amount_paid_int, @change_amount_int,
      @status, @created_by, @created_at
    )
  `,
  INSERT_SALE_ITEM: `
    INSERT INTO sales_items (
      sale_item_id, sale_id, product_id, option_id, option_name_snapshot,
      quantity_int, base_quantity_int, unit_price_int, unit_cost_int,
      discount_amount_int, subtotal_int
    ) VALUES (
      @sale_item_id, @sale_id, @product_id, @option_id, @option_name_snapshot,
      @quantity_int, @base_quantity_int, @unit_price_int, @unit_cost_int,
      @discount_amount_int, @subtotal_int
    )
  `,
  FIND_SALE_BY_ID: "SELECT * FROM sales_transactions WHERE sale_id = ?",
  FIND_SALE_ITEMS: `
    SELECT si.*, p.product_name, p.base_unit
    FROM sales_items si
    LEFT JOIN products p ON p.product_id = si.product_id
    WHERE si.sale_id = ?
  `,
  LIST_RECENT_SALES: "SELECT * FROM sales_transactions ORDER BY created_at DESC LIMIT ?",
  RETURNED_QUANTITIES_BY_SALE: `
    SELECT sri.sale_item_id, SUM(sri.quantity_int) AS returned_qty_int
    FROM sales_return_items sri
    INNER JOIN sales_returns sr ON sr.return_id = sri.return_id
    WHERE sr.sale_id = ?
    GROUP BY sri.sale_item_id
  `,
  REFUNDED_CREDIT_BY_SALE: `
    SELECT COALESCE(SUM(credit_refund_amount_int), 0) AS total_credit_refund_int
    FROM sales_returns
    WHERE sale_id = ?
  `,
  INSERT_RETURN: `
    INSERT INTO sales_returns (
      return_id, sale_id, shift_id, total_refund_amount_int,
      credit_refund_amount_int, cash_refund_amount_int, remarks, created_by, created_at
    ) VALUES (
      @return_id, @sale_id, @shift_id, @total_refund_amount_int,
      @credit_refund_amount_int, @cash_refund_amount_int, @remarks, @created_by, @created_at
    )
  `,
  INSERT_RETURN_ITEM: `
    INSERT INTO sales_return_items (
      return_item_id, return_id, sale_item_id, product_id,
      quantity_int, base_quantity_int, refund_amount_int
    ) VALUES (
      @return_item_id, @return_id, @sale_item_id, @product_id,
      @quantity_int, @base_quantity_int, @refund_amount_int
    )
  `
};
