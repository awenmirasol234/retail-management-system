import { requireAuth } from "../auth/middleware.js";
import { requireFeature } from "../shared/features.js";
import {
  createSqliteCashMovementRepository,
  createSqliteShiftRepository
} from "./sqlite-repo.js";
import {
  closeShift,
  getActiveShift,
  getShift,
  listShifts,
  openShift,
  recordCashMovement
} from "./use-cases.js";
import { createShiftsRouter } from "./routes.js";

export function createShiftsRepositories(database) {
  return {
    shiftRepository: createSqliteShiftRepository(database),
    cashMovementRepository: createSqliteCashMovementRepository(database)
  };
}

export function createShiftsUseCases(sharedDeps) {
  return {
    openShift: function (input) { return openShift(sharedDeps, input); },
    getActiveShift: function (input) { return getActiveShift(sharedDeps, input); },
    recordCashMovement: function (input) { return recordCashMovement(sharedDeps, input); },
    closeShift: function (input) { return closeShift(sharedDeps, input); },
    getShift: function (input) { return getShift(sharedDeps, input); },
    listShifts: function (input) { return listShifts(sharedDeps, input); }
  };
}

export function mountShiftsRoutes(app, context) {
  app.use("/api/shifts", requireFeature(context.features, "cashDrawer"));
  app.use("/api/shifts", requireAuth);
  app.use("/api", createShiftsRouter({ useCases: context.useCases }));
}
