import { CloudSyncFailedError, validateStoreSettings } from "./domain.js";
import { ValidationError } from "../shared/errors.js";

export function createGetSettingsUseCase(dependencies) {
  const settingsRepository = dependencies.settingsRepository;
  async function getSettings() {
    return settingsRepository.getSettings();
  }
  getSettings.execute = getSettings;
  return getSettings;
}

export function createUpdateSettingsUseCase(dependencies) {
  const settingsRepository = dependencies.settingsRepository;
  const clock = dependencies.clock;

  async function updateSettings(input) {
    validateStoreSettings(input);
    const current = await settingsRepository.getSettings();
    const nowIso = clock.nowIso();

    const updated = Object.assign({}, current, { updated_at: nowIso });

    const stringFields = [
      "store_name",
      "tagline",
      "address",
      "phone",
      "tax_number",
      "receipt_header",
      "receipt_footer",
      "cloud_sync_url"
    ];
    for (let i = 0; i < stringFields.length; i = i + 1) {
      const field = stringFields[i];
      if (input[field] !== undefined) {
        if (input[field] === null) {
          updated[field] = "";
        } else {
          updated[field] = input[field].trim();
        }
      }
    }

    if (input.default_low_stock_threshold !== undefined) {
      updated.default_low_stock_threshold = Number(input.default_low_stock_threshold);
    }

    if (input.cloud_sync_interval !== undefined) {
      updated.cloud_sync_interval = input.cloud_sync_interval;
    }

    const toggleFields = ["sound_enabled", "show_cashier_on_receipt", "cloud_sync_enabled"];
    for (let i = 0; i < toggleFields.length; i = i + 1) {
      const field = toggleFields[i];
      if (input[field] === undefined) {
        continue;
      }
      if (input[field] === true) {
        updated[field] = 1;
      } else if (input[field] === false) {
        updated[field] = 0;
      } else {
        updated[field] = input[field];
      }
    }

    await settingsRepository.saveSettings(updated);
    return updated;
  }

  updateSettings.execute = updateSettings;
  return updateSettings;
}

export function createCreateDatabaseBackupUseCase(dependencies) {
  const backupService = dependencies.databaseBackupService;
  const clock = dependencies.clock;

  return async function createDatabaseBackup() {
    const backup = await backupService.createBackup();
    const date = clock.nowIso().slice(0, 10);
    return {
      path: backup.path,
      filename: "storeflow-backup-" + date + ".db",
      cleanup: backup.cleanup
    };
  };
}

export function createSyncDatabaseToCloudUseCase(dependencies) {
  const settingsRepository = dependencies.settingsRepository;
  const backupService = dependencies.databaseBackupService;
  const cloudSyncUploader = dependencies.cloudSyncUploader;
  const clock = dependencies.clock;

  return async function syncDatabaseToCloud() {
    const current = await settingsRepository.getSettings();
    let syncUrl = "";
    if (current && current.cloud_sync_url) {
      syncUrl = current.cloud_sync_url.trim();
    }
    if (!syncUrl) {
      throw new ValidationError("Cloud sync URL is not configured");
    }

    const nowIso = clock.nowIso();
    const date = nowIso.slice(0, 10);
    const filename = "storeflow-backup-" + date + ".db";
    const backup = await backupService.createBackup();

    try {
      await cloudSyncUploader.uploadBackup({
        url: syncUrl,
        filePath: backup.path,
        filename: filename,
        storeName: current.store_name || "Duane Store",
        syncedAt: nowIso
      });

      const updatedSuccess = Object.assign({}, current, {
        cloud_sync_last_at: nowIso,
        cloud_sync_last_status: "SUCCESS",
        cloud_sync_last_error: "",
        updated_at: nowIso
      });
      await settingsRepository.saveSettings(updatedSuccess);

      return {
        synced_at: nowIso,
        status: "SUCCESS",
        filename: filename
      };
    } catch (error) {
      let errorMessage = "Cloud sync failed";
      if (error instanceof CloudSyncFailedError && error.message) {
        errorMessage = String(error.message).slice(0, 200);
      }
      const updatedFailure = Object.assign({}, current, {
        cloud_sync_last_at: nowIso,
        cloud_sync_last_status: "FAILED",
        cloud_sync_last_error: errorMessage,
        updated_at: nowIso
      });
      await settingsRepository.saveSettings(updatedFailure);
      if (error instanceof CloudSyncFailedError) {
        throw error;
      }
      throw new CloudSyncFailedError();
    } finally {
      if (typeof backup.cleanup === "function") {
        backup.cleanup();
      }
    }
  };
}
