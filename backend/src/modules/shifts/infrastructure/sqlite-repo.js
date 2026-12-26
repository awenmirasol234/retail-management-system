import { fromMoneyInt, toMoneyInt } from "../../../shared/domain/decimal.js";
import { CASH_MOVEMENT_QUERIES, SHIFT_QUERIES } from "./queries.js";

function mapShiftRow(row) {
  if (!row) {
    return null;
  }
  let expectedCash = null;
  if (row.expected_cash_int !== null && row.expected_cash_int !== undefined) {
    expectedCash = fromMoneyInt(row.expected_cash_int);
  }
  let actualCash = null;
  if (row.actual_cash_int !== null && row.actual_cash_int !== undefined) {
    actualCash = fromMoneyInt(row.actual_cash_int);
  }
  let variance = null;
  if (row.variance_int !== null && row.variance_int !== undefined) {
    variance = fromMoneyInt(row.variance_int);
  }

  return {
    shift_id: row.shift_id,
    user_id: row.user_id,
    opened_at: row.opened_at,
    closed_at: row.closed_at,
    opening_cash: fromMoneyInt(row.opening_cash_int),
    expected_cash: expectedCash,
    actual_cash: actualCash,
    variance: variance,
    notes: row.notes,
    status: row.status
  };
}

function mapCashMovementRow(row) {
  if (!row) {
    return null;
  }
  return {
    movement_id: row.movement_id,
    shift_id: row.shift_id,
    type: row.type,
    amount: fromMoneyInt(row.amount_int),
    remarks: row.remarks,
    created_by: row.created_by,
    created_at: row.created_at
  };
}

function readOptionalMoneyInt(value, fieldName) {
  if (value === null || value === undefined) {
    return null;
  }
  return toMoneyInt(value, fieldName);
}

function mapShiftMoneyFields(shift) {
  return {
    expected_cash_int: readOptionalMoneyInt(shift.expected_cash, "expected_cash"),
    actual_cash_int: readOptionalMoneyInt(shift.actual_cash, "actual_cash"),
    variance_int: readOptionalMoneyInt(shift.variance, "variance")
  };
}

function mapShiftTotals(rows) {
  return {
    cash_sales: fromMoneyInt(rows.sales.total),
    cash_utang_payments: fromMoneyInt(rows.utang.total),
    cash_in: fromMoneyInt(rows.cashIn.total),
    cash_out: fromMoneyInt(rows.cashOut.total),
    cash_refunds: fromMoneyInt(rows.refunds.total)
  };
}

function resolveListQuery(filters, statements) {
  if (filters.user_id && filters.status) {
    return {
      statement: statements.byUserAndStatus,
      parameters: [filters.user_id, filters.status]
    };
  }
  if (filters.user_id) {
    return {
      statement: statements.byUser,
      parameters: [filters.user_id]
    };
  }
  if (filters.status) {
    return {
      statement: statements.byStatus,
      parameters: [filters.status]
    };
  }
  return {
    statement: statements.all,
    parameters: []
  };
}

export function createSqliteShiftRepository(database) {
  const insertStmt = database.prepare(SHIFT_QUERIES.INSERT);
  const updateStmt = database.prepare(SHIFT_QUERIES.UPDATE);
  const findByIdStmt = database.prepare(SHIFT_QUERIES.FIND_BY_ID);
  const findActiveByUserStmt = database.prepare(SHIFT_QUERIES.FIND_ACTIVE_BY_USER);
  const salesTotalStmt = database.prepare(SHIFT_QUERIES.SALES_TOTAL);
  const utangTotalStmt = database.prepare(SHIFT_QUERIES.UTANG_TOTAL);
  const cashInTotalStmt = database.prepare(SHIFT_QUERIES.CASH_IN_TOTAL);
  const cashOutTotalStmt = database.prepare(SHIFT_QUERIES.CASH_OUT_TOTAL);
  const refundTotalStmt = database.prepare(SHIFT_QUERIES.REFUND_TOTAL);
  const listByUserAndStatusStmt = database.prepare(SHIFT_QUERIES.LIST_BY_USER_AND_STATUS);
  const listByUserStmt = database.prepare(SHIFT_QUERIES.LIST_BY_USER);
  const listByStatusStmt = database.prepare(SHIFT_QUERIES.LIST_BY_STATUS);
  const listAllShiftsStmt = database.prepare(SHIFT_QUERIES.LIST_ALL);

  return {
    async save(shift) {
      const moneyFields = mapShiftMoneyFields(shift);

      const existing = findByIdStmt.get(shift.shift_id);
      if (existing) {
        updateStmt.run({
          shift_id: shift.shift_id,
          closed_at: shift.closed_at,
          expected_cash_int: moneyFields.expected_cash_int,
          actual_cash_int: moneyFields.actual_cash_int,
          variance_int: moneyFields.variance_int,
          notes: shift.notes,
          status: shift.status
        });
      } else {
        insertStmt.run({
          shift_id: shift.shift_id,
          user_id: shift.user_id,
          opened_at: shift.opened_at,
          closed_at: shift.closed_at,
          opening_cash_int: toMoneyInt(shift.opening_cash, "opening_cash"),
          expected_cash_int: moneyFields.expected_cash_int,
          actual_cash_int: moneyFields.actual_cash_int,
          variance_int: moneyFields.variance_int,
          notes: shift.notes,
          status: shift.status
        });
      }
      return shift;
    },

    async findById(shiftId) {
      const row = findByIdStmt.get(shiftId);
      return mapShiftRow(row);
    },

    async findActiveByUserId(userId) {
      const row = findActiveByUserStmt.get(userId);
      return mapShiftRow(row);
    },

    async getShiftTotals(shiftId) {
      return mapShiftTotals({
        sales: salesTotalStmt.get(shiftId),
        utang: utangTotalStmt.get(shiftId),
        cashIn: cashInTotalStmt.get(shiftId),
        cashOut: cashOutTotalStmt.get(shiftId),
        refunds: refundTotalStmt.get(shiftId)
      });
    },

    async list(filters) {
      const safeFilters = filters || {};
      let limit = 50;
      if (safeFilters.limit) {
        const parsedLimit = Number(safeFilters.limit);
        if (Number.isInteger(parsedLimit) && parsedLimit > 0) {
          limit = parsedLimit;
        }
      }
      let offset = 0;
      if (safeFilters.offset) {
        const parsedOffset = Number(safeFilters.offset);
        if (Number.isInteger(parsedOffset) && parsedOffset >= 0) {
          offset = parsedOffset;
        }
      }

      const query = resolveListQuery(safeFilters, {
        byUserAndStatus: listByUserAndStatusStmt,
        byUser: listByUserStmt,
        byStatus: listByStatusStmt,
        all: listAllShiftsStmt
      });
      const rows = query.statement.all.apply(
        query.statement,
        query.parameters.concat([limit, offset])
      );

      const listResult = [];
      for (let i = 0; i < rows.length; i = i + 1) {
        listResult.push(mapShiftRow(rows[i]));
      }
      return listResult;
    }
  };
}

export function createSqliteCashMovementRepository(database) {
  const insertStmt = database.prepare(CASH_MOVEMENT_QUERIES.INSERT);
  const listByShiftStmt = database.prepare(CASH_MOVEMENT_QUERIES.LIST_BY_SHIFT);
  const updateStmt = database.prepare(CASH_MOVEMENT_QUERIES.UPDATE);
  const deleteStmt = database.prepare(CASH_MOVEMENT_QUERIES.DELETE);

  return {
    async save(movement) {
      insertStmt.run({
        movement_id: movement.movement_id,
        shift_id: movement.shift_id,
        type: movement.type,
        amount_int: toMoneyInt(movement.amount, "amount"),
        remarks: movement.remarks,
        created_by: movement.created_by,
        created_at: movement.created_at
      });
      return movement;
    },
    async update(movement) {
      updateStmt.run({
        movement_id: movement.movement_id,
        amount_int: toMoneyInt(movement.amount, "amount"),
        remarks: movement.remarks
      });
      return movement;
    },
    async delete(movementId) {
      deleteStmt.run(movementId);
    },

    async listByShiftId(shiftId) {
      const rows = listByShiftStmt.all(shiftId);
      const result = [];
      for (let i = 0; i < rows.length; i = i + 1) {
        result.push(mapCashMovementRow(rows[i]));
      }
      return result;
    }
  };
}
