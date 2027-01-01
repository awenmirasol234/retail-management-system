CREATE TABLE IF NOT EXISTS product_categories (
  category_id TEXT PRIMARY KEY,
  category_name TEXT NOT NULL,
  description TEXT,
  is_active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS product_units (
  unit_id TEXT PRIMARY KEY,
  unit_name TEXT NOT NULL UNIQUE,
  is_active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS suppliers (
  supplier_id TEXT PRIMARY KEY,
  supplier_name TEXT NOT NULL,
  contact_person TEXT,
  phone TEXT,
  address TEXT,
  is_active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS products (
  product_id TEXT PRIMARY KEY,
  category_id TEXT,
  product_name TEXT NOT NULL,
  barcode TEXT,
  description TEXT,
  image_url TEXT,
  base_unit TEXT NOT NULL,
  current_stock_int INTEGER NOT NULL DEFAULT 0,
  cost_price_int INTEGER NOT NULL DEFAULT 0,
  selling_price_int INTEGER NOT NULL,
  reorder_level_int INTEGER NOT NULL DEFAULT 0,
  allow_custom_amount INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  deleted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (category_id) REFERENCES product_categories(category_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_products_active_barcode
  ON products(barcode)
  WHERE barcode IS NOT NULL AND deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS product_selling_options (
  option_id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL,
  option_name TEXT NOT NULL,
  barcode TEXT,
  quantity_int INTEGER NOT NULL,
  price_int INTEGER NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (product_id) REFERENCES products(product_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_selling_options_barcode
  ON product_selling_options(barcode)
  WHERE barcode IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_selling_options_product_id
  ON product_selling_options(product_id);

CREATE TABLE IF NOT EXISTS inventory_transactions (
  transaction_id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL,
  supplier_id TEXT,
  option_id TEXT,
  transaction_type TEXT NOT NULL,
  quantity_int INTEGER NOT NULL,
  unit_cost_int INTEGER NOT NULL DEFAULT 0,
  reference_number TEXT,
  remarks TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (product_id) REFERENCES products(product_id),
  FOREIGN KEY (supplier_id) REFERENCES suppliers(supplier_id),
  FOREIGN KEY (option_id) REFERENCES product_selling_options(option_id)
);

CREATE INDEX IF NOT EXISTS idx_inventory_tx_product_id
  ON inventory_transactions(product_id);

CREATE TABLE IF NOT EXISTS receipt_sequences (
  business_date TEXT PRIMARY KEY,
  last_sequence INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS sales_transactions (
  sale_id TEXT PRIMARY KEY,
  receipt_number TEXT NOT NULL UNIQUE,
  shift_id TEXT,
  customer_id TEXT,
  payment_method TEXT NOT NULL,
  subtotal_amount_int INTEGER NOT NULL,
  discount_amount_int INTEGER NOT NULL DEFAULT 0,
  total_amount_int INTEGER NOT NULL,
  cash_amount_int INTEGER NOT NULL DEFAULT 0,
  credit_amount_int INTEGER NOT NULL DEFAULT 0,
  amount_paid_int INTEGER NOT NULL DEFAULT 0,
  change_amount_int INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'COMPLETED',
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sales_created_at
  ON sales_transactions(created_at);

CREATE TABLE IF NOT EXISTS sales_items (
  sale_item_id TEXT PRIMARY KEY,
  sale_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  option_id TEXT,
  option_name_snapshot TEXT NOT NULL,
  quantity_int INTEGER NOT NULL,
  base_quantity_int INTEGER NOT NULL,
  unit_price_int INTEGER NOT NULL,
  unit_cost_int INTEGER NOT NULL,
  discount_amount_int INTEGER NOT NULL DEFAULT 0,
  subtotal_int INTEGER NOT NULL,
  FOREIGN KEY (sale_id) REFERENCES sales_transactions(sale_id),
  FOREIGN KEY (product_id) REFERENCES products(product_id),
  FOREIGN KEY (option_id) REFERENCES product_selling_options(option_id)
);

CREATE INDEX IF NOT EXISTS idx_sales_items_sale_id
  ON sales_items(sale_id);

CREATE TABLE IF NOT EXISTS sales_returns (
  return_id TEXT PRIMARY KEY,
  sale_id TEXT NOT NULL,
  shift_id TEXT,
  total_refund_amount_int INTEGER NOT NULL,
  credit_refund_amount_int INTEGER NOT NULL DEFAULT 0,
  cash_refund_amount_int INTEGER NOT NULL DEFAULT 0,
  remarks TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (sale_id) REFERENCES sales_transactions(sale_id)
);

CREATE TABLE IF NOT EXISTS sales_return_items (
  return_item_id TEXT PRIMARY KEY,
  return_id TEXT NOT NULL,
  sale_item_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  quantity_int INTEGER NOT NULL,
  base_quantity_int INTEGER NOT NULL,
  refund_amount_int INTEGER NOT NULL,
  FOREIGN KEY (return_id) REFERENCES sales_returns(return_id),
  FOREIGN KEY (sale_item_id) REFERENCES sales_items(sale_item_id),
  FOREIGN KEY (product_id) REFERENCES products(product_id)
);

CREATE TABLE IF NOT EXISTS customers (
  customer_id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  phone TEXT,
  address TEXT,
  credit_limit_int INTEGER,
  current_balance_int INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_customers_full_name
  ON customers(full_name);

CREATE TABLE IF NOT EXISTS credit_transactions (
  credit_tx_id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL,
  sale_id TEXT,
  shift_id TEXT,
  type TEXT NOT NULL,
  amount_int INTEGER NOT NULL,
  remarks TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (customer_id) REFERENCES customers(customer_id),
  FOREIGN KEY (sale_id) REFERENCES sales_transactions(sale_id)
);

CREATE INDEX IF NOT EXISTS idx_credit_tx_customer_id
  ON credit_transactions(customer_id);

CREATE INDEX IF NOT EXISTS idx_credit_tx_created_at
  ON credit_transactions(created_at);

CREATE TABLE IF NOT EXISTS users (
  user_id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL,
  pin_hash TEXT NOT NULL,
  pin_salt TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username
  ON users(username);

CREATE TABLE IF NOT EXISTS user_sessions (
  session_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  token TEXT NOT NULL UNIQUE,
  token_hashed INTEGER NOT NULL DEFAULT 1,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(user_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_user_sessions_token
  ON user_sessions(token);

CREATE INDEX IF NOT EXISTS idx_user_sessions_user_id
  ON user_sessions(user_id);

CREATE TABLE IF NOT EXISTS audit_logs (
  audit_log_id TEXT PRIMARY KEY,
  actor_user_id TEXT,
  actor_username TEXT,
  actor_role TEXT,
  method TEXT NOT NULL,
  path TEXT NOT NULL,
  status_code INTEGER NOT NULL,
  ip_address TEXT,
  user_agent TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at
  ON audit_logs(created_at);

CREATE TABLE IF NOT EXISTS cashier_shifts (
  shift_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  opened_at TEXT NOT NULL,
  closed_at TEXT,
  opening_cash_int INTEGER NOT NULL,
  expected_cash_int INTEGER,
  actual_cash_int INTEGER,
  variance_int INTEGER,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'OPEN',
  FOREIGN KEY (user_id) REFERENCES users(user_id)
);

CREATE INDEX IF NOT EXISTS idx_shifts_user_id
  ON cashier_shifts(user_id);

CREATE INDEX IF NOT EXISTS idx_shifts_status
  ON cashier_shifts(status);

CREATE TRIGGER IF NOT EXISTS cashier_shifts_one_open_per_user_insert
BEFORE INSERT ON cashier_shifts
WHEN NEW.status = 'OPEN' AND EXISTS (
  SELECT 1 FROM cashier_shifts
  WHERE user_id = NEW.user_id AND status = 'OPEN'
)
BEGIN
  SELECT RAISE(ABORT, 'User already has an active shift');
END;

CREATE TRIGGER IF NOT EXISTS cashier_shifts_one_open_per_user_update
BEFORE UPDATE OF user_id, status ON cashier_shifts
WHEN NEW.status = 'OPEN' AND EXISTS (
  SELECT 1 FROM cashier_shifts
  WHERE user_id = NEW.user_id AND status = 'OPEN' AND shift_id <> NEW.shift_id
)
BEGIN
  SELECT RAISE(ABORT, 'User already has an active shift');
END;

CREATE TABLE IF NOT EXISTS cash_movements (
  movement_id TEXT PRIMARY KEY,
  shift_id TEXT NOT NULL,
  type TEXT NOT NULL,
  amount_int INTEGER NOT NULL,
  remarks TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (shift_id) REFERENCES cashier_shifts(shift_id)
);

CREATE INDEX IF NOT EXISTS idx_cash_movements_shift_id
  ON cash_movements(shift_id);

CREATE TABLE IF NOT EXISTS expenses (
  expense_id TEXT PRIMARY KEY,
  amount_int INTEGER NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  expense_date TEXT NOT NULL,
  payment_method TEXT NOT NULL DEFAULT 'OTHER',
  shift_id TEXT,
  cash_movement_id TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (shift_id) REFERENCES cashier_shifts(shift_id),
  FOREIGN KEY (cash_movement_id) REFERENCES cash_movements(movement_id)
);

CREATE INDEX IF NOT EXISTS idx_expenses_date
  ON expenses(expense_date);

CREATE INDEX IF NOT EXISTS idx_expenses_category
  ON expenses(category);

CREATE INDEX IF NOT EXISTS idx_expenses_shift_id
  ON expenses(shift_id);

CREATE TABLE IF NOT EXISTS store_settings (
  id TEXT PRIMARY KEY DEFAULT 'default',
  store_name TEXT NOT NULL,
  tagline TEXT,
  address TEXT,
  phone TEXT,
  tax_number TEXT,
  receipt_header TEXT,
  receipt_footer TEXT,
  default_low_stock_threshold INTEGER NOT NULL DEFAULT 5,
  sound_enabled INTEGER NOT NULL DEFAULT 1,
  show_cashier_on_receipt INTEGER NOT NULL DEFAULT 1,
  cloud_sync_enabled INTEGER NOT NULL DEFAULT 0,
  cloud_sync_url TEXT NOT NULL DEFAULT '',
  cloud_sync_interval TEXT NOT NULL DEFAULT 'OFF',
  cloud_sync_last_at TEXT NOT NULL DEFAULT '',
  cloud_sync_last_status TEXT NOT NULL DEFAULT '',
  cloud_sync_last_error TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);
