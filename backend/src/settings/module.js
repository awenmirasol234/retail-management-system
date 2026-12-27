import { ROLES } from "../auth/domain.js";
import { requireAuthOrOwnerForWrite, requireRole } from "../auth/middleware.js";
import { requireFeature } from "../shared/features.js";
import { createSqliteSettingsRepository } from "./sqlite-repo.js";
import {
  createDatabaseBackup,
  getSettings,
  syncDatabaseToCloud,
  updateSettings
} from "./use-cases.js";
import { createSettingsRouter } from "./routes.js";

export function createSettingsRepositories(database, clock) {
  return {
    settingsRepository: createSqliteSettingsRepository(database, clock)
  };
}

export function createSettingsUseCases(sharedDeps, cloudSyncUploader) {
  const syncDeps = {
    settingsRepository: sharedDeps.settingsRepository,
    databaseBackupService: sharedDeps.databaseBackupService,
    cloudSyncUploader: cloudSyncUploader,
    clock: sharedDeps.clock
  };

  return {
    getSettings: function (input) { return getSettings(sharedDeps, input); },
    updateSettings: function (input) { return updateSettings(sharedDeps, input); },
    createDatabaseBackup: function () { return createDatabaseBackup(sharedDeps); },
    syncDatabaseToCloud: function () { return syncDatabaseToCloud(syncDeps); }
  };
}

export function mountSettingsRoutes(app, context) {
  app.use("/api/settings/backup", requireFeature(context.features, "databaseBackup"));
  app.use("/api/settings/cloud-sync", requireFeature(context.features, "databaseBackup"));
  app.use("/api/settings/backup", requireRole([ROLES.OWNER]));
  app.use("/api/settings", requireAuthOrOwnerForWrite);
  app.use("/api", createSettingsRouter({ useCases: context.useCases }));
}
