import { ROLES } from "../auth/domain/domain.js";
import { createRequireAuthOrOwnerForWrite } from "../auth/presentation/middleware.js";
import { requireFeature } from "../../shared/domain/features.js";
import { createSqliteSettingsRepository } from "./infrastructure/sqlite-repo.js";
import {
  createCreateDatabaseBackupUseCase,
  createGetSettingsUseCase,
  createSyncDatabaseToCloudUseCase,
  createUpdateSettingsUseCase
} from "./application/use-cases.js";
import { createSettingsRouter } from "./presentation/routes.js";

export const settingsModule = {
  key: "settings",

  createRepositories(database, services) {
    return {
      settingsRepository: createSqliteSettingsRepository(database, services.clock)
    };
  },

  createUseCases(sharedDeps, services) {
    const syncDatabaseToCloudUseCase = createSyncDatabaseToCloudUseCase({
      settingsRepository: sharedDeps.settingsRepository,
      databaseBackupService: sharedDeps.databaseBackupService,
      cloudSyncUploader: services.cloudSyncUploader,
      clock: sharedDeps.clock
    });

    return {
      getSettings: createGetSettingsUseCase(sharedDeps),
      updateSettings: createUpdateSettingsUseCase(sharedDeps),
      createDatabaseBackup: createCreateDatabaseBackupUseCase(sharedDeps),
      syncDatabaseToCloud: syncDatabaseToCloudUseCase
    };
  },

  mount(app, context) {
    const authMiddleware = context.authMiddleware;
    const requireAuthOrOwnerForWrite = createRequireAuthOrOwnerForWrite(authMiddleware);

    app.use("/api/settings/backup", requireFeature(context.features, "databaseBackup"));
    app.use("/api/settings/cloud-sync", requireFeature(context.features, "databaseBackup"));
    app.use("/api/settings/backup", authMiddleware.requireRole([ROLES.OWNER]));
    app.use("/api/settings", requireAuthOrOwnerForWrite);
    app.use("/api", createSettingsRouter({ useCases: context.useCases }));
  }
};
