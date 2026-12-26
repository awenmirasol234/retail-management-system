import { ConflictError, NotFoundError, ValidationError } from "../../../shared/domain/errors.js";
import {
  calculateExpectedCash,
  calculateVariance,
  createCashMovementEntity,
  createCashierShiftEntity,
  SHIFT_STATUSES,
  validateActualCash
} from "../domain/domain.js";
import {
  normalizeOptionalEnum,
  normalizeOptionalText,
  parseNonNegativeOffset,
  parsePositiveLimit,
  requireNonEmptyText
} from "../../../shared/domain/validation.js";
import { runInUnitOfWork } from "../../../shared/domain/ports.js";

function buildShiftSummary(shift, totals) {
  return Object.assign({}, totals, { opening_cash: shift.opening_cash });
}

function normalizeInput(input) {
  if (!input) {
    return {};
  }
  return input;
}

async function findShiftOrThrow(shiftRepository, shiftId) {
  const shift = await shiftRepository.findById(shiftId);
  if (!shift) {
    throw new NotFoundError("Shift not found");
  }
  return shift;
}

function appendNotes(existingNotes, additionalNotes) {
  if (additionalNotes === null) {
    return existingNotes;
  }
  if (existingNotes) {
    return existingNotes + " | " + additionalNotes;
  }
  return additionalNotes;
}

async function buildShiftReconciliation(shiftRepository, shift, actualCash) {
  const totals = await shiftRepository.getShiftTotals(shift.shift_id);
  const summary = buildShiftSummary(shift, totals);
  const expectedCash = calculateExpectedCash(summary);
  const variance = calculateVariance(actualCash, expectedCash);
  summary.expected_cash = expectedCash;
  summary.actual_cash = actualCash;
  summary.variance = variance;
  return {
    summary: summary,
    expected_cash: expectedCash,
    variance: variance
  };
}

export function createOpenShiftUseCase(dependencies) {
  return async function openShift(input) {
    const safeInput = normalizeInput(input);
    return runInUnitOfWork(dependencies.unitOfWork, async function runOpenShift() {
      const userId = requireNonEmptyText(safeInput.user_id, "user_id");

      if (dependencies.userRepository) {
        const user = await dependencies.userRepository.findById(userId);
        if (!user) {
          throw new NotFoundError("User not found");
        }
        if (!user.is_active) {
          throw new ValidationError("User account is inactive");
        }
      }

      const existing = await dependencies.shiftRepository.findActiveByUserId(userId);
      if (existing) {
        throw new ConflictError("User already has an active shift");
      }

      const shiftId = dependencies.idGenerator.nextId();
      const now = dependencies.clock.nowIso();
      const shift = createCashierShiftEntity({
        shift_id: shiftId,
        user_id: userId,
        opened_at: now,
        closed_at: null,
        opening_cash: safeInput.opening_cash,
        expected_cash: null,
        actual_cash: null,
        variance: null,
        notes: safeInput.notes,
        status: SHIFT_STATUSES.OPEN
      });

      try {
        await dependencies.shiftRepository.save(shift);
      } catch (error) {
        if (error.message === "User already has an active shift") {
          throw new ConflictError("User already has an active shift");
        }
        throw error;
      }
      return { shift: shift };
    });
  };
}

export function createGetActiveShiftUseCase(dependencies) {
  return async function getActiveShift(input) {
    const safeInput = normalizeInput(input);
    const userId = requireNonEmptyText(safeInput.user_id, "user_id");

    const shift = await dependencies.shiftRepository.findActiveByUserId(userId);
    if (!shift) {
      return null;
    }

    const totals = await dependencies.shiftRepository.getShiftTotals(shift.shift_id);
    const summary = buildShiftSummary(shift, totals);
    summary.expected_cash = calculateExpectedCash(summary);

    return {
      shift: shift,
      summary: summary
    };
  };
}

export function createRecordCashMovementUseCase(dependencies) {
  return async function recordCashMovement(input) {
    const safeInput = normalizeInput(input);
    return runInUnitOfWork(dependencies.unitOfWork, async function runRecordCashMovement() {
      const shiftId = requireNonEmptyText(safeInput.shift_id, "shift_id");

      const shift = await findShiftOrThrow(dependencies.shiftRepository, shiftId);
      if (shift.status !== SHIFT_STATUSES.OPEN) {
        throw new ValidationError("Cannot record cash movement on a closed shift");
      }

      const movementId = dependencies.idGenerator.nextId();
      const now = dependencies.clock.nowIso();
      const movement = createCashMovementEntity({
        movement_id: movementId,
        shift_id: shiftId,
        type: safeInput.type,
        amount: safeInput.amount,
        remarks: safeInput.remarks,
        created_by: safeInput.created_by,
        created_at: now
      });

      await dependencies.cashMovementRepository.save(movement);
      return { cash_movement: movement };
    });
  };
}

export function createCloseShiftUseCase(dependencies) {
  return async function closeShift(input) {
    const safeInput = normalizeInput(input);
    return runInUnitOfWork(dependencies.unitOfWork, async function runCloseShift() {
      const shiftId = requireNonEmptyText(safeInput.shift_id, "shift_id");

      const shift = await findShiftOrThrow(dependencies.shiftRepository, shiftId);
      if (shift.status !== SHIFT_STATUSES.OPEN) {
        throw new ValidationError("Shift is already closed");
      }

      const actualCash = validateActualCash(safeInput.actual_cash);
      const reconciliation = await buildShiftReconciliation(
        dependencies.shiftRepository,
        shift,
        actualCash
      );
      const now = dependencies.clock.nowIso();

      const additionalNotes = normalizeOptionalText(safeInput.notes, "notes");
      const finalNotes = appendNotes(shift.notes, additionalNotes);

      const updatedShift = Object.assign({}, shift, {
        status: SHIFT_STATUSES.CLOSED,
        closed_at: now,
        expected_cash: reconciliation.expected_cash,
        actual_cash: actualCash,
        variance: reconciliation.variance,
        notes: finalNotes
      });

      await dependencies.shiftRepository.save(updatedShift);

      return {
        shift: updatedShift,
        summary: reconciliation.summary
      };
    });
  };
}

export function createGetShiftUseCase(dependencies) {
  return async function getShift(input) {
    const safeInput = normalizeInput(input);
    const shiftId = requireNonEmptyText(safeInput.shift_id, "shift_id");

    const shift = await findShiftOrThrow(dependencies.shiftRepository, shiftId);

    const totals = await dependencies.shiftRepository.getShiftTotals(shiftId);
    const movements = await dependencies.cashMovementRepository.listByShiftId(shiftId);
    const summary = buildShiftSummary(shift, totals);

    let expectedCash = shift.expected_cash;
    if (expectedCash === null || expectedCash === undefined) {
      expectedCash = calculateExpectedCash(summary);
    }

    let variance = shift.variance;
    if (shift.actual_cash !== null && shift.actual_cash !== undefined) {
      if (variance === null || variance === undefined) {
        variance = calculateVariance(shift.actual_cash, expectedCash);
      }
    }

    summary.expected_cash = expectedCash;
    summary.actual_cash = shift.actual_cash;
    summary.variance = variance;

    return {
      shift: shift,
      movements: movements,
      summary: summary
    };
  };
}

export function createListShiftsUseCase(dependencies) {
  return async function listShifts(input) {
    const safeInput = normalizeInput(input);
    const filters = {
      user_id: normalizeOptionalText(safeInput.user_id, "user_id"),
      status: normalizeOptionalEnum(
        safeInput.status,
        new Set(Object.values(SHIFT_STATUSES)),
        "status"
      ),
      limit: parsePositiveLimit(safeInput.limit, undefined, "limit"),
      offset: parseNonNegativeOffset(safeInput.offset, undefined, "offset")
    };
    return dependencies.shiftRepository.list(filters);
  };
}
