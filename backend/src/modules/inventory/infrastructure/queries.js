export const PRODUCT_QUERIES = {
  FIND_BY_ID: "SELECT * FROM products WHERE product_id = ?",
  FIND_BY_BARCODE: "SELECT * FROM products WHERE barcode = ? AND deleted_at IS NULL",
  LIST_ALL:
    "SELECT * FROM products WHERE deleted_at IS NULL ORDER BY product_name ASC, product_id ASC LIMIT ? OFFSET ?",
  UPSERT: `
    INSERT INTO products (
      product_id, category_id, product_name, barcode, description, image_url,
      base_unit, current_stock_int, cost_price_int, selling_price_int,
      reorder_level_int, allow_custom_amount, is_active, deleted_at, created_at, updated_at
    ) VALUES (
      @product_id, @category_id, @product_name, @barcode, @description, @image_url,
      @base_unit, @current_stock_int, @cost_price_int, @selling_price_int,
      @reorder_level_int, @allow_custom_amount, @is_active, @deleted_at, @created_at, @updated_at
    )
    ON CONFLICT(product_id) DO UPDATE SET
      category_id = excluded.category_id,
      product_name = excluded.product_name,
      barcode = excluded.barcode,
      description = excluded.description,
      image_url = excluded.image_url,
      base_unit = excluded.base_unit,
      current_stock_int = excluded.current_stock_int,
      cost_price_int = excluded.cost_price_int,
      selling_price_int = excluded.selling_price_int,
      reorder_level_int = excluded.reorder_level_int,
      allow_custom_amount = excluded.allow_custom_amount,
      is_active = excluded.is_active,
      deleted_at = excluded.deleted_at,
      updated_at = excluded.updated_at
  `
};

export const SELLING_OPTION_QUERIES = {
  FIND_BY_ID: "SELECT * FROM product_selling_options WHERE option_id = ?",
  FIND_BY_BARCODE: "SELECT * FROM product_selling_options WHERE barcode = ?",
  LIST_BY_PRODUCT:
    "SELECT * FROM product_selling_options WHERE product_id = ? ORDER BY option_name ASC",
  UPSERT: `
    INSERT INTO product_selling_options (
      option_id, product_id, option_name, barcode, quantity_int, price_int,
      is_active, created_at, updated_at
    ) VALUES (
      @option_id, @product_id, @option_name, @barcode, @quantity_int, @price_int,
      @is_active, @created_at, @updated_at
    )
    ON CONFLICT(option_id) DO UPDATE SET
      option_name = excluded.option_name,
      barcode = excluded.barcode,
      quantity_int = excluded.quantity_int,
      price_int = excluded.price_int,
      is_active = excluded.is_active,
      updated_at = excluded.updated_at
  `
};

export const INVENTORY_TRANSACTION_QUERIES = {
  INSERT: `
    INSERT INTO inventory_transactions (
      transaction_id, product_id, supplier_id, option_id, transaction_type,
      quantity_int, unit_cost_int, reference_number, remarks, created_by, created_at
    ) VALUES (
      @transaction_id, @product_id, @supplier_id, @option_id, @transaction_type,
      @quantity_int, @unit_cost_int, @reference_number, @remarks, @created_by, @created_at
    )
  `,
  LIST_BY_PRODUCT:
    "SELECT * FROM inventory_transactions WHERE product_id = ? ORDER BY created_at DESC"
};

export const CATEGORY_QUERIES = {
  LIST_ALL: "SELECT * FROM product_categories ORDER BY category_name ASC",
  FIND_BY_ID: "SELECT * FROM product_categories WHERE category_id = ?",
  UPSERT: `
    INSERT INTO product_categories (category_id, category_name, description, is_active)
    VALUES (@category_id, @category_name, @description, @is_active)
    ON CONFLICT(category_id) DO UPDATE SET
      category_name = excluded.category_name,
      description = excluded.description,
      is_active = excluded.is_active
  `
};

export const SUPPLIER_QUERIES = {
  LIST_ALL: "SELECT * FROM suppliers ORDER BY supplier_name ASC",
  FIND_BY_ID: "SELECT * FROM suppliers WHERE supplier_id = ?",
  UPSERT: `
    INSERT INTO suppliers (supplier_id, supplier_name, contact_person, phone, address, is_active)
    VALUES (@supplier_id, @supplier_name, @contact_person, @phone, @address, @is_active)
    ON CONFLICT(supplier_id) DO UPDATE SET
      supplier_name = excluded.supplier_name,
      contact_person = excluded.contact_person,
      phone = excluded.phone,
      address = excluded.address,
      is_active = excluded.is_active
  `
};

export const UNIT_QUERIES = {
  LIST_ALL:
    "SELECT unit_id, unit_name, is_active FROM product_units WHERE is_active = 1 ORDER BY rowid ASC"
};
