import { fromMoneyInt, fromQuantityInt, toMoneyInt, toQuantityInt } from "../../../shared/domain/decimal.js";
import { fromSqliteBool, mapRows, toSqliteBool } from "../../../db/sqlite-mapping.js";
import {
  CATEGORY_QUERIES,
  INVENTORY_TRANSACTION_QUERIES,
  PRODUCT_QUERIES,
  SELLING_OPTION_QUERIES,
  SUPPLIER_QUERIES,
  UNIT_QUERIES
} from "./queries.js";

function mapProductRow(row) {
  if (!row) {
    return null;
  }
  return {
    product_id: row.product_id,
    category_id: row.category_id,
    product_name: row.product_name,
    barcode: row.barcode,
    description: row.description,
    image_url: row.image_url,
    base_unit: row.base_unit,
    current_stock: fromQuantityInt(row.current_stock_int),
    cost_price: fromMoneyInt(row.cost_price_int),
    selling_price: fromMoneyInt(row.selling_price_int),
    reorder_level: fromQuantityInt(row.reorder_level_int),
    allow_custom_amount: fromSqliteBool(row.allow_custom_amount),
    is_active: fromSqliteBool(row.is_active),
    deleted_at: row.deleted_at,
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

function mapSellingOptionRow(row) {
  if (!row) {
    return null;
  }
  return {
    option_id: row.option_id,
    product_id: row.product_id,
    option_name: row.option_name,
    barcode: row.barcode,
    quantity: fromQuantityInt(row.quantity_int),
    price: fromMoneyInt(row.price_int),
    is_active: fromSqliteBool(row.is_active),
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

function mapInventoryTransactionRow(row) {
  if (!row) {
    return null;
  }
  return {
    transaction_id: row.transaction_id,
    product_id: row.product_id,
    supplier_id: row.supplier_id,
    option_id: row.option_id,
    transaction_type: row.transaction_type,
    quantity: fromQuantityInt(row.quantity_int),
    unit_cost: fromMoneyInt(row.unit_cost_int),
    reference_number: row.reference_number,
    remarks: row.remarks,
    created_by: row.created_by,
    created_at: row.created_at
  };
}

function mapCategoryRow(row) {
  if (!row) {
    return null;
  }
  return {
    category_id: row.category_id,
    category_name: row.category_name,
    description: row.description,
    is_active: fromSqliteBool(row.is_active)
  };
}

function mapSupplierRow(row) {
  if (!row) {
    return null;
  }
  return {
    supplier_id: row.supplier_id,
    supplier_name: row.supplier_name,
    contact_person: row.contact_person,
    phone: row.phone,
    address: row.address,
    is_active: fromSqliteBool(row.is_active)
  };
}

export function createSqliteProductRepository(database) {
  const findByIdStmt = database.prepare(PRODUCT_QUERIES.FIND_BY_ID);
  const findByBarcodeStmt = database.prepare(PRODUCT_QUERIES.FIND_BY_BARCODE);
  const listAllStmt = database.prepare(PRODUCT_QUERIES.LIST_ALL);
  const upsertStmt = database.prepare(PRODUCT_QUERIES.UPSERT);

  return {
    async findById(productId) {
      return mapProductRow(findByIdStmt.get(productId));
    },
    async findByBarcode(barcode) {
      return mapProductRow(findByBarcodeStmt.get(barcode));
    },
    async listAll(filters) {
      const safeFilters = filters || {};
      let limit = -1;
      if (Number.isInteger(safeFilters.limit) && safeFilters.limit > 0) {
        limit = safeFilters.limit;
      }
      let offset = 0;
      if (Number.isInteger(safeFilters.offset) && safeFilters.offset > 0) {
        offset = safeFilters.offset;
      }
      return mapRows(listAllStmt.all(limit, offset), mapProductRow);
    },
    async save(product) {
      upsertStmt.run({
        product_id: product.product_id,
        category_id: product.category_id,
        product_name: product.product_name,
        barcode: product.barcode,
        description: product.description,
        image_url: product.image_url,
        base_unit: product.base_unit,
        current_stock_int: toQuantityInt(product.current_stock, "current_stock"),
        cost_price_int: toMoneyInt(product.cost_price, "cost_price"),
        selling_price_int: toMoneyInt(product.selling_price, "selling_price"),
        reorder_level_int: toQuantityInt(product.reorder_level, "reorder_level"),
        allow_custom_amount: toSqliteBool(product.allow_custom_amount),
        is_active: toSqliteBool(product.is_active),
        deleted_at: product.deleted_at,
        created_at: product.created_at,
        updated_at: product.updated_at
      });
    }
  };
}

export function createSqliteSellingOptionRepository(database) {
  const findByIdStmt = database.prepare(SELLING_OPTION_QUERIES.FIND_BY_ID);
  const findByBarcodeStmt = database.prepare(SELLING_OPTION_QUERIES.FIND_BY_BARCODE);
  const listByProductStmt = database.prepare(SELLING_OPTION_QUERIES.LIST_BY_PRODUCT);
  const upsertStmt = database.prepare(SELLING_OPTION_QUERIES.UPSERT);

  return {
    async findById(optionId) {
      return mapSellingOptionRow(findByIdStmt.get(optionId));
    },
    async findByBarcode(barcode) {
      return mapSellingOptionRow(findByBarcodeStmt.get(barcode));
    },
    async listByProductId(productId) {
      return mapRows(listByProductStmt.all(productId), mapSellingOptionRow);
    },
    async save(option) {
      upsertStmt.run({
        option_id: option.option_id,
        product_id: option.product_id,
        option_name: option.option_name,
        barcode: option.barcode,
        quantity_int: toQuantityInt(option.quantity, "quantity"),
        price_int: toMoneyInt(option.price, "price"),
        is_active: toSqliteBool(option.is_active),
        created_at: option.created_at,
        updated_at: option.updated_at
      });
    }
  };
}

export function createSqliteInventoryTransactionRepository(database) {
  const insertStmt = database.prepare(INVENTORY_TRANSACTION_QUERIES.INSERT);
  const listByProductStmt = database.prepare(INVENTORY_TRANSACTION_QUERIES.LIST_BY_PRODUCT);

  return {
    async save(transaction) {
      insertStmt.run({
        transaction_id: transaction.transaction_id,
        product_id: transaction.product_id,
        supplier_id: transaction.supplier_id,
        option_id: transaction.option_id,
        transaction_type: transaction.transaction_type,
        quantity_int: toQuantityInt(transaction.quantity, "quantity"),
        unit_cost_int: toMoneyInt(transaction.unit_cost, "unit_cost"),
        reference_number: transaction.reference_number,
        remarks: transaction.remarks,
        created_by: transaction.created_by,
        created_at: transaction.created_at
      });
    },
    async listByProductId(productId) {
      return mapRows(listByProductStmt.all(productId), mapInventoryTransactionRow);
    }
  };
}

export function createSqliteCategoryRepository(database) {
  const listAllStmt = database.prepare(CATEGORY_QUERIES.LIST_ALL);
  const findByIdStmt = database.prepare(CATEGORY_QUERIES.FIND_BY_ID);
  const upsertStmt = database.prepare(CATEGORY_QUERIES.UPSERT);

  return {
    async listAll() {
      return mapRows(listAllStmt.all(), mapCategoryRow);
    },
    async findById(categoryId) {
      return mapCategoryRow(findByIdStmt.get(categoryId));
    },
    async save(category) {
      upsertStmt.run({
        category_id: category.category_id,
        category_name: category.category_name,
        description: category.description,
        is_active: toSqliteBool(category.is_active)
      });
    }
  };
}

export function createSqliteSupplierRepository(database) {
  const listAllStmt = database.prepare(SUPPLIER_QUERIES.LIST_ALL);
  const findByIdStmt = database.prepare(SUPPLIER_QUERIES.FIND_BY_ID);
  const upsertStmt = database.prepare(SUPPLIER_QUERIES.UPSERT);

  return {
    async listAll() {
      return mapRows(listAllStmt.all(), mapSupplierRow);
    },
    async findById(supplierId) {
      return mapSupplierRow(findByIdStmt.get(supplierId));
    },
    async save(supplier) {
      upsertStmt.run({
        supplier_id: supplier.supplier_id,
        supplier_name: supplier.supplier_name,
        contact_person: supplier.contact_person,
        phone: supplier.phone,
        address: supplier.address,
        is_active: toSqliteBool(supplier.is_active)
      });
    }
  };
}

function mapUnitRow(row) {
  if (!row) {
    return null;
  }
  return {
    unit_id: row.unit_id,
    unit_name: row.unit_name,
    is_active: fromSqliteBool(row.is_active)
  };
}

export function createSqliteUnitRepository(database) {
  const listAllStmt = database.prepare(UNIT_QUERIES.LIST_ALL);

  return {
    async listAll() {
      return mapRows(listAllStmt.all(), mapUnitRow);
    }
  };
}
