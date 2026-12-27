import { requireFeature } from "../shared/features.js";
import {
  createSqliteCashMovementRepository,
  createSqliteShiftRepository
} from "./sqlite-repo.js";
import {
  createCloseShiftUseCase,
  createGetActiveShiftUseCase,
  createGetShiftUseCase,
  createListShiftsUseCase,
  createOpenShiftUseCase,
  createRecordCashMovementUseCase
} from "./use-cases.js";
import { createShiftsRouter } from "./routes.js";

export const shiftsModule = {
  key: "shifts",

  createRepositories(database) {
    return {
      shiftRepository: createSqliteShiftRepository(database),
      cashMovementRepository: createSqliteCashMovementRepository(database)
    };
  },

  createUseCases(sharedDeps) {
    return {
      openShift: createOpenShiftUseCase(sharedDeps),
      getActiveShift: createGetActiveShiftUseCase(sharedDeps),
      recordCashMovement: createRecordCashMovementUseCase(sharedDeps),
      closeShift: createCloseShiftUseCase(sharedDeps),
      getShift: createGetShiftUseCase(sharedDeps),
      listShifts: createListShiftsUseCase(sharedDeps)
    };
  },

  mount(app, context) {
    app.use("/api/shifts", requireFeature(context.features, "cashDrawer"));
    app.use("/api/shifts", context.authMiddleware.requireAuth);
    app.use("/api", createShiftsRouter({ useCases: context.useCases }));
  }
};
