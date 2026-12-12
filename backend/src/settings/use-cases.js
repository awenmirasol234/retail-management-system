import { CloudSyncFailedError, validateStoreSettings } from "./domain.js";
import { ValidationError } from "../shared/errors.js";

const NORMALIZED_STRING_FIELDS = [
  "store_name", "tagline", "address", "phone", "tax_number",
  "receipt_header", "receipt_footer", "cloud_sync_url"
];
const TOGGLE_FIELDS = ["sound_enabled", "show_cashier_on_receipt", "cloud_sync_enabled"];

function applyStringUpdates(settings, input) {
  for (const field of NORMALIZED_STRING_FIELDS) {
    if (input[field] !== undefined) {
      if (input[field] === null) {
        settings[field] = "";
      } else {
        settings[field] = input[field].trim();
      }
    }
  }
}

function applyNumericUpdates(settings, input) {
  if (input.default_low_stock_threshold !== undefined) {
    settings.default_low_stock_threshold = Number(input.default_low_stock_threshold);
  }
  for (const field of TOGGLE_FIELDS) {
    if (input[field] === undefined) {
      continue;
    }
    if (input[field] === true) {
      settings[field] = 1;
    } else if (input[field] === false) {
      settings[field] = 0;
    } else {
      settings[field] = input[field];
    }
  }
}

function applyIntervalUpdate(settings, input) {
  if (input.cloud_sync_interval !== undefined) {
    settings.cloud_sync_interval = input.cloud_sync_interval;
  }
}

function mergeSettings(current, input, updatedAt) {
  const updated = Object.assign({}, current, { updated_at: updatedAt });
  applyStringUpdates(updated, input);
  applyNumericUpdates(updated, input);
  applyIntervalUpdate(updated, input);
  return updated;
}

const CLOUD_SYNC_FIELDS = [
  "cloud_sync_enabled",
  "cloud_sync_url",
  "cloud_sync_interval",
  "cloud_sync_last_at",
  "cloud_sync_last_status",
  "cloud_sync_last_error"
];

export function createGetSettingsUseCase(dependencies) {
  const settingsRepository = dependencies.settingsRepository;
  async function getSettings(input) {
    const settings = await settingsRepository.getSettings();
    if (!input) {
      return settings;
    }
    if (input.role === "OWNER") {
      return settings;
    }
    const publicSettings = Object.assign({}, settings);
    for (let index = 0; index < CLOUD_SYNC_FIELDS.length; index = index + 1) {
      delete publicSettings[CLOUD_SYNC_FIELDS[index]];
    }
    return publicSettings;
  }
  return getSettings;
}

export function createUpdateSettingsUseCase(dependencies) {
  const settingsRepository = dependencies.settingsRepository;
  const clock = dependencies.clock;

  async function updateSettings(input) {
    validateStoreSettings(input);
    const current = await settingsRepository.getSettings();
    const nowIso = clock.nowIso();

    const updated = mergeSettings(current, input, nowIso);
    await settingsRepository.saveSettings(updated);
    return updated;
  }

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
        storeName: current.store_name || "Retail Management System",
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
