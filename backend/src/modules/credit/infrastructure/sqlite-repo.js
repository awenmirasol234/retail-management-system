import { fromMoneyInt, toMoneyInt } from "../../../shared/domain/decimal.js";
import { fromSqliteBool, mapRows, toSqliteBool } from "../../../db/sqlite-mapping.js";
import { CREDIT_TRANSACTION_QUERIES, CUSTOMER_QUERIES } from "./queries.js";

function toNullableMoneyInt(value, fieldName) {
  if (value === null || value === undefined) {
    return null;
  }
  return toMoneyInt(value, fieldName);
}

function mapCustomerRow(row) {
  if (!row) {
    return null;
  }
  let creditLimit = null;
  if (row.credit_limit_int !== null && row.credit_limit_int !== undefined) {
    creditLimit = fromMoneyInt(row.credit_limit_int);
  }
  return {
    customer_id: row.customer_id,
    full_name: row.full_name,
    phone: row.phone,
    address: row.address,
    credit_limit: creditLimit,
    current_balance: fromMoneyInt(row.current_balance_int),
    is_active: fromSqliteBool(row.is_active),
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

function mapCreditTransactionRow(row) {
  if (!row) {
    return null;
  }
  return {
    credit_tx_id: row.credit_tx_id,
    customer_id: row.customer_id,
    sale_id: row.sale_id,
    shift_id: row.shift_id,
    type: row.type,
    amount: fromMoneyInt(row.amount_int),
    remarks: row.remarks,
    created_by: row.created_by,
    created_at: row.created_at
  };
}

export function createSqliteCustomerRepository(database) {
  const insertOrUpdateStmt = database.prepare(CUSTOMER_QUERIES.UPSERT);
  const findByIdStmt = database.prepare(CUSTOMER_QUERIES.FIND_BY_ID);
  const listAllStmt = database.prepare(CUSTOMER_QUERIES.LIST_ALL);
  const searchStmt = database.prepare(CUSTOMER_QUERIES.SEARCH);

  return {
    async save(customer) {
      const limitInt = toNullableMoneyInt(customer.credit_limit, "credit_limit");
      const balanceInt = toMoneyInt(customer.current_balance, "current_balance");

      insertOrUpdateStmt.run(
        customer.customer_id,
        customer.full_name,
        customer.phone,
        customer.address,
        limitInt,
        balanceInt,
        toSqliteBool(customer.is_active),
        customer.created_at,
        customer.updated_at
      );
      return customer;
    },

    async findById(customerId) {
      const row = findByIdStmt.get(customerId);
      return mapCustomerRow(row);
    },

    async listAll() {
      const rows = listAllStmt.all();
      return mapRows(rows, mapCustomerRow);
    },

    async search(query) {
      const pattern = "%" + query + "%";
      const rows = searchStmt.all(pattern, pattern);
      return mapRows(rows, mapCustomerRow);
    }
  };
}

export function createSqliteCreditTransactionRepository(database) {
  const insertStmt = database.prepare(CREDIT_TRANSACTION_QUERIES.INSERT);
  const listByCustomerIdStmt = database.prepare(
    CREDIT_TRANSACTION_QUERIES.LIST_BY_CUSTOMER_ID
  );

  return {
    async save(tx) {
      const amountInt = toMoneyInt(tx.amount, "amount");
      insertStmt.run(
        tx.credit_tx_id,
        tx.customer_id,
        tx.sale_id,
        tx.shift_id,
        tx.type,
        amountInt,
        tx.remarks,
        tx.created_by,
        tx.created_at
      );
      return tx;
    },

    async listByCustomerId(customerId, limit) {
      const safeLimit = limit || 50;
      const rows = listByCustomerIdStmt.all(customerId, safeLimit);
      return mapRows(rows, mapCreditTransactionRow);
    }
  };
}
