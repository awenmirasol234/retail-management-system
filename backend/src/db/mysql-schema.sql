-- Store Management System MySQL schema
-- Requires MySQL 8.0+ and uses InnoDB transactions.

CREATE TABLE IF NOT EXISTS product_categories (
  category_id VARCHAR(191) PRIMARY KEY,
  category_name VARCHAR(255) NOT NULL,
  description TEXT,
  is_active TINYINT(1) NOT NULL DEFAULT 1
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS product_units (
  unit_id VARCHAR(191) PRIMARY KEY,
  unit_name VARCHAR(100) NOT NULL UNIQUE,
  is_active TINYINT(1) NOT NULL DEFAULT 1
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS suppliers (
  supplier_id VARCHAR(191) PRIMARY KEY,
  supplier_name VARCHAR(255) NOT NULL,
  contact_person VARCHAR(255),
  phone VARCHAR(100),
  address TEXT,
  is_active TINYINT(1) NOT NULL DEFAULT 1
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS products (
  product_id VARCHAR(191) PRIMARY KEY,
  category_id VARCHAR(191),
  product_name VARCHAR(255) NOT NULL,
  barcode VARCHAR(255),
  description TEXT,
  image_url VARCHAR(2048),
  base_unit VARCHAR(100) NOT NULL,
  current_stock_int BIGINT NOT NULL DEFAULT 0,
  cost_price_int BIGINT NOT NULL DEFAULT 0,
  selling_price_int BIGINT NOT NULL,
  reorder_level_int BIGINT NOT NULL DEFAULT 0,
  allow_custom_amount TINYINT(1) NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  deleted_at DATETIME(3),
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  active_barcode VARCHAR(255)
    GENERATED ALWAYS AS (
      CASE WHEN deleted_at IS NULL THEN barcode ELSE NULL END
    ) STORED,
  CONSTRAINT fk_products_category
    FOREIGN KEY (category_id) REFERENCES product_categories(category_id),
  UNIQUE KEY uq_products_active_barcode (active_barcode),
  KEY idx_products_category_id (category_id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS product_selling_options (
  option_id VARCHAR(191) PRIMARY KEY,
  product_id VARCHAR(191) NOT NULL,
  option_name VARCHAR(255) NOT NULL,
  barcode VARCHAR(255),
  quantity_int BIGINT NOT NULL,
  price_int BIGINT NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  CONSTRAINT fk_selling_options_product
    FOREIGN KEY (product_id) REFERENCES products(product_id),
  UNIQUE KEY uq_selling_options_barcode (barcode),
  KEY idx_selling_options_product_id (product_id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS inventory_transactions (
  transaction_id VARCHAR(191) PRIMARY KEY,
  product_id VARCHAR(191) NOT NULL,
  supplier_id VARCHAR(191),
  option_id VARCHAR(191),
  transaction_type VARCHAR(50) NOT NULL,
  quantity_int BIGINT NOT NULL,
  unit_cost_int BIGINT NOT NULL DEFAULT 0,
  reference_number VARCHAR(255),
  remarks TEXT,
  created_by VARCHAR(191) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  CONSTRAINT fk_inventory_product
    FOREIGN KEY (product_id) REFERENCES products(product_id),
  CONSTRAINT fk_inventory_supplier
    FOREIGN KEY (supplier_id) REFERENCES suppliers(supplier_id),
  CONSTRAINT fk_inventory_option
    FOREIGN KEY (option_id) REFERENCES product_selling_options(option_id),
  KEY idx_inventory_tx_product_id (product_id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS receipt_sequences (
  business_date DATE PRIMARY KEY,
  last_sequence INT NOT NULL DEFAULT 0
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sales_transactions (
  sale_id VARCHAR(191) PRIMARY KEY,
  receipt_number VARCHAR(255) NOT NULL UNIQUE,
  shift_id VARCHAR(191),
  customer_id VARCHAR(191),
  payment_method VARCHAR(50) NOT NULL,
  subtotal_amount_int BIGINT NOT NULL,
  discount_amount_int BIGINT NOT NULL DEFAULT 0,
  total_amount_int BIGINT NOT NULL,
  cash_amount_int BIGINT NOT NULL DEFAULT 0,
  credit_amount_int BIGINT NOT NULL DEFAULT 0,
  amount_paid_int BIGINT NOT NULL DEFAULT 0,
  change_amount_int BIGINT NOT NULL DEFAULT 0,
  status VARCHAR(50) NOT NULL DEFAULT 'COMPLETED',
  created_by VARCHAR(191) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  KEY idx_sales_created_at (created_at)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sales_items (
  sale_item_id VARCHAR(191) PRIMARY KEY,
  sale_id VARCHAR(191) NOT NULL,
  product_id VARCHAR(191) NOT NULL,
  option_id VARCHAR(191),
  option_name_snapshot VARCHAR(255) NOT NULL,
  quantity_int BIGINT NOT NULL,
  base_quantity_int BIGINT NOT NULL,
  unit_price_int BIGINT NOT NULL,
  unit_cost_int BIGINT NOT NULL,
  discount_amount_int BIGINT NOT NULL DEFAULT 0,
  subtotal_int BIGINT NOT NULL,
  CONSTRAINT fk_sales_items_sale
    FOREIGN KEY (sale_id) REFERENCES sales_transactions(sale_id),
  CONSTRAINT fk_sales_items_product
    FOREIGN KEY (product_id) REFERENCES products(product_id),
  CONSTRAINT fk_sales_items_option
    FOREIGN KEY (option_id) REFERENCES product_selling_options(option_id),
  KEY idx_sales_items_sale_id (sale_id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sales_returns (
  return_id VARCHAR(191) PRIMARY KEY,
  sale_id VARCHAR(191) NOT NULL,
  shift_id VARCHAR(191),
  total_refund_amount_int BIGINT NOT NULL,
  credit_refund_amount_int BIGINT NOT NULL DEFAULT 0,
  cash_refund_amount_int BIGINT NOT NULL DEFAULT 0,
  remarks TEXT NOT NULL,
  created_by VARCHAR(191) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  CONSTRAINT fk_sales_returns_sale
    FOREIGN KEY (sale_id) REFERENCES sales_transactions(sale_id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sales_return_items (
  return_item_id VARCHAR(191) PRIMARY KEY,
  return_id VARCHAR(191) NOT NULL,
  sale_item_id VARCHAR(191) NOT NULL,
  product_id VARCHAR(191) NOT NULL,
  quantity_int BIGINT NOT NULL,
  base_quantity_int BIGINT NOT NULL,
  refund_amount_int BIGINT NOT NULL,
  CONSTRAINT fk_return_items_return
    FOREIGN KEY (return_id) REFERENCES sales_returns(return_id),
  CONSTRAINT fk_return_items_sale_item
    FOREIGN KEY (sale_item_id) REFERENCES sales_items(sale_item_id),
  CONSTRAINT fk_return_items_product
    FOREIGN KEY (product_id) REFERENCES products(product_id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS customers (
  customer_id VARCHAR(191) PRIMARY KEY,
  full_name VARCHAR(255) NOT NULL,
  phone VARCHAR(100),
  address TEXT,
  credit_limit_int BIGINT,
  current_balance_int BIGINT NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  KEY idx_customers_full_name (full_name)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS credit_transactions (
  credit_tx_id VARCHAR(191) PRIMARY KEY,
  customer_id VARCHAR(191) NOT NULL,
  sale_id VARCHAR(191),
  shift_id VARCHAR(191),
  type VARCHAR(50) NOT NULL,
  amount_int BIGINT NOT NULL,
  remarks TEXT,
  created_by VARCHAR(191) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  CONSTRAINT fk_credit_customer
    FOREIGN KEY (customer_id) REFERENCES customers(customer_id),
  CONSTRAINT fk_credit_sale
    FOREIGN KEY (sale_id) REFERENCES sales_transactions(sale_id),
  KEY idx_credit_tx_customer_id (customer_id),
  KEY idx_credit_tx_created_at (created_at)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS users (
  user_id VARCHAR(191) PRIMARY KEY,
  username VARCHAR(100) NOT NULL UNIQUE,
  full_name VARCHAR(255) NOT NULL,
  role VARCHAR(50) NOT NULL,
  pin_hash VARCHAR(255) NOT NULL,
  pin_salt VARCHAR(255) NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_sessions (
  session_id VARCHAR(191) PRIMARY KEY,
  user_id VARCHAR(191) NOT NULL,
  token VARCHAR(255) NOT NULL UNIQUE,
  token_hashed TINYINT(1) NOT NULL DEFAULT 1,
  expires_at DATETIME(3) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  CONSTRAINT fk_sessions_user
    FOREIGN KEY (user_id) REFERENCES users(user_id),
  KEY idx_user_sessions_user_id (user_id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS cashier_shifts (
  shift_id VARCHAR(191) PRIMARY KEY,
  user_id VARCHAR(191) NOT NULL,
  opened_at DATETIME(3) NOT NULL,
  closed_at DATETIME(3),
  opening_cash_int BIGINT NOT NULL,
  expected_cash_int BIGINT,
  actual_cash_int BIGINT,
  variance_int BIGINT,
  notes TEXT,
  status VARCHAR(50) NOT NULL DEFAULT 'OPEN',
  CONSTRAINT fk_shifts_user
    FOREIGN KEY (user_id) REFERENCES users(user_id),
  KEY idx_shifts_user_id (user_id),
  KEY idx_shifts_status (status)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

DELIMITER //

DROP TRIGGER IF EXISTS cashier_shifts_one_open_per_user_insert//
CREATE TRIGGER cashier_shifts_one_open_per_user_insert
BEFORE INSERT ON cashier_shifts
FOR EACH ROW
BEGIN
  IF NEW.status = 'OPEN' AND EXISTS (
    SELECT 1
    FROM cashier_shifts
    WHERE user_id = NEW.user_id AND status = 'OPEN'
  ) THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'User already has an active shift';
  END IF;
END//

DROP TRIGGER IF EXISTS cashier_shifts_one_open_per_user_update//
CREATE TRIGGER cashier_shifts_one_open_per_user_update
BEFORE UPDATE ON cashier_shifts
FOR EACH ROW
BEGIN
  IF NEW.status = 'OPEN' AND EXISTS (
    SELECT 1
    FROM cashier_shifts
    WHERE user_id = NEW.user_id
      AND status = 'OPEN'
      AND shift_id <> NEW.shift_id
  ) THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'User already has an active shift';
  END IF;
END//

DELIMITER ;

CREATE TABLE IF NOT EXISTS cash_movements (
  movement_id VARCHAR(191) PRIMARY KEY,
  shift_id VARCHAR(191) NOT NULL,
  type VARCHAR(50) NOT NULL,
  amount_int BIGINT NOT NULL,
  remarks TEXT NOT NULL,
  created_by VARCHAR(191) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  CONSTRAINT fk_cash_movements_shift
    FOREIGN KEY (shift_id) REFERENCES cashier_shifts(shift_id),
  KEY idx_cash_movements_shift_id (shift_id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS expenses (
  expense_id VARCHAR(191) PRIMARY KEY,
  amount_int BIGINT NOT NULL,
  category VARCHAR(100) NOT NULL,
  description TEXT NOT NULL,
  expense_date DATE NOT NULL,
  payment_method VARCHAR(50) NOT NULL DEFAULT 'OTHER',
  shift_id VARCHAR(191),
  cash_movement_id VARCHAR(191),
  created_by VARCHAR(191) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  CONSTRAINT fk_expenses_shift
    FOREIGN KEY (shift_id) REFERENCES cashier_shifts(shift_id),
  CONSTRAINT fk_expenses_cash_movement
    FOREIGN KEY (cash_movement_id) REFERENCES cash_movements(movement_id),
  KEY idx_expenses_date (expense_date),
  KEY idx_expenses_category (category),
  KEY idx_expenses_shift_id (shift_id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS store_settings (
  id VARCHAR(191) PRIMARY KEY DEFAULT 'default',
  store_name VARCHAR(255) NOT NULL,
  tagline TEXT,
  address TEXT,
  phone VARCHAR(100),
  tax_number VARCHAR(100),
  receipt_header TEXT,
  receipt_footer TEXT,
  default_low_stock_threshold BIGINT NOT NULL DEFAULT 5,
  sound_enabled TINYINT(1) NOT NULL DEFAULT 1,
  show_cashier_on_receipt TINYINT(1) NOT NULL DEFAULT 1,
  cloud_sync_enabled TINYINT(1) NOT NULL DEFAULT 0,
  cloud_sync_url VARCHAR(500) NOT NULL DEFAULT '',
  cloud_sync_interval VARCHAR(20) NOT NULL DEFAULT 'OFF',
  cloud_sync_last_at VARCHAR(50) NOT NULL DEFAULT '',
  cloud_sync_last_status VARCHAR(50) NOT NULL DEFAULT '',
  cloud_sync_last_error TEXT NOT NULL,
  updated_at DATETIME(3) NOT NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
