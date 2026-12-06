import { fromMoneyInt, toMoneyInt } from "../shared/decimal.js";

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
  const insertStmt = database.prepare(`
    INSERT INTO cashier_shifts (
      shift_id, user_id, opened_at, closed_at,
      opening_cash_int, expected_cash_int, actual_cash_int, variance_int,
      notes, status
    ) VALUES (
      @shift_id, @user_id, @opened_at, @closed_at,
      @opening_cash_int, @expected_cash_int, @actual_cash_int, @variance_int,
      @notes, @status
    )
  `);

  const updateStmt = database.prepare(`
    UPDATE cashier_shifts
    SET closed_at = @closed_at,
        expected_cash_int = @expected_cash_int,
        actual_cash_int = @actual_cash_int,
        variance_int = @variance_int,
        notes = @notes,
        status = @status
    WHERE shift_id = @shift_id
  `);

  const findByIdStmt = database.prepare(`
    SELECT * FROM cashier_shifts WHERE shift_id = ?
  `);

  const findActiveByUserStmt = database.prepare(`
    SELECT * FROM cashier_shifts
    WHERE user_id = ? AND status = 'OPEN'
    ORDER BY opened_at DESC
    LIMIT 1
  `);

  const salesTotalStmt = database.prepare(`
    SELECT COALESCE(SUM(cash_amount_int), 0) AS total
    FROM sales_transactions
    WHERE shift_id = ? AND status = 'COMPLETED'
  `);

  const utangTotalStmt = database.prepare(`
    SELECT COALESCE(SUM(amount_int), 0) AS total
    FROM credit_transactions
    WHERE shift_id = ? AND type = 'PAYMENT'
  `);

  const cashInTotalStmt = database.prepare(`
    SELECT COALESCE(SUM(amount_int), 0) AS total
    FROM cash_movements
    WHERE shift_id = ? AND type = 'CASH_IN'
  `);

  const cashOutTotalStmt = database.prepare(`
    SELECT COALESCE(SUM(amount_int), 0) AS total
    FROM cash_movements
    WHERE shift_id = ? AND type = 'CASH_OUT'
  `);

  const refundTotalStmt = database.prepare(`
    SELECT COALESCE(SUM(cash_refund_amount_int), 0) AS total
    FROM sales_returns
    WHERE shift_id = ?
  `);

  const listByUserAndStatusStmt = database.prepare(`
    SELECT * FROM cashier_shifts
    WHERE user_id = ? AND status = ?
    ORDER BY opened_at DESC
    LIMIT ? OFFSET ?
  `);

  const listByUserStmt = database.prepare(`
    SELECT * FROM cashier_shifts
    WHERE user_id = ?
    ORDER BY opened_at DESC
    LIMIT ? OFFSET ?
  `);

  const listByStatusStmt = database.prepare(`
    SELECT * FROM cashier_shifts
    WHERE status = ?
    ORDER BY opened_at DESC
    LIMIT ? OFFSET ?
  `);

  const listAllShiftsStmt = database.prepare(`
    SELECT * FROM cashier_shifts
    ORDER BY opened_at DESC
    LIMIT ? OFFSET ?
  `);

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
  const insertStmt = database.prepare(`
    INSERT INTO cash_movements (
      movement_id, shift_id, type, amount_int, remarks, created_by, created_at
    ) VALUES (
      @movement_id, @shift_id, @type, @amount_int, @remarks, @created_by, @created_at
    )
  `);

  const listByShiftStmt = database.prepare(`
    SELECT * FROM cash_movements
    WHERE shift_id = ?
    ORDER BY created_at ASC
  `);
  const updateStmt = database.prepare(`
    UPDATE cash_movements
    SET amount_int = @amount_int,
        remarks = @remarks
    WHERE movement_id = @movement_id
  `);
  const deleteStmt = database.prepare("DELETE FROM cash_movements WHERE movement_id = ?");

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
