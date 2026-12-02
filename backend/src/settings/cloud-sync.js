import fs from "node:fs";
import { CloudSyncFailedError } from "./domain.js";

const DEFAULT_UPLOAD_TIMEOUT_MS = 30000;
const DEFAULT_POLL_INTERVAL_MS = 60000;

export function getSyncIntervalMs(interval) {
  if (interval === "HOURLY") {
    return 60 * 60 * 1000;
  }
  if (interval === "DAILY") {
    return 24 * 60 * 60 * 1000;
  }
  return 0;
}

export function isSyncDue(settings, nowIso) {
  if (!settings || Number(settings.cloud_sync_enabled) !== 1) {
    return false;
  }
  if (!settings.cloud_sync_url || typeof settings.cloud_sync_url !== "string" || !settings.cloud_sync_url.trim()) {
    return false;
  }
  const intervalMs = getSyncIntervalMs(settings.cloud_sync_interval);
  if (intervalMs <= 0) {
    return false;
  }
  if (!settings.cloud_sync_last_at) {
    return true;
  }

  const lastMs = Date.parse(settings.cloud_sync_last_at);
  const nowMs = Date.parse(nowIso);
  if (!Number.isFinite(lastMs) || !Number.isFinite(nowMs)) {
    return true;
  }
  return nowMs - lastMs >= intervalMs;
}

export function createHttpCloudSyncUploader(dependencies) {
  let safeDeps = dependencies;
  if (!safeDeps) {
    safeDeps = {};
  }

  let fetchImpl = safeDeps.fetchImpl;
  if (!fetchImpl && typeof fetch === "function") {
    fetchImpl = fetch;
  }

  let timeoutMs = Number(safeDeps.timeoutMs);
  if (!Number.isInteger(timeoutMs) || timeoutMs <= 0) {
    timeoutMs = DEFAULT_UPLOAD_TIMEOUT_MS;
  }

  return {
    async uploadBackup(options) {
      if (!fetchImpl) {
        throw new CloudSyncFailedError("HTTP fetch is not available in this runtime");
      }
      if (!options || !options.url) {
        throw new CloudSyncFailedError("Cloud sync URL is required");
      }

      const fileBuffer = await fs.promises.readFile(options.filePath);
      const controller = new AbortController();
      const timer = setTimeout(function abortUpload() {
        controller.abort();
      }, timeoutMs);

      try {
        const headers = {
          "Content-Type": "application/octet-stream",
          "X-Backup-Filename": String(options.filename || "storeflow-backup.db")
        };
        if (options.storeName) {
          headers["X-Store-Name"] = String(options.storeName);
        }
        if (options.syncedAt) {
          headers["X-Synced-At"] = String(options.syncedAt);
        }

        const response = await fetchImpl(options.url, {
          method: "POST",
          headers: headers,
          body: fileBuffer,
          signal: controller.signal
        });

        if (!response || !response.ok) {
          let statusLabel = "unknown";
          if (response && response.status !== undefined) {
            statusLabel = String(response.status);
          }
          throw new CloudSyncFailedError("Cloud sync endpoint returned HTTP " + statusLabel);
        }
      } catch (error) {
        if (error instanceof CloudSyncFailedError) {
          throw error;
        }
        if (error && error.name === "AbortError") {
          throw new CloudSyncFailedError("Cloud sync upload timed out");
        }
        let message = "Cloud sync upload failed";
        if (error && error.message) {
          message = error.message;
        }
        throw new CloudSyncFailedError(message);
      } finally {
        clearTimeout(timer);
      }
    }
  };
}

export function createCloudSyncScheduler(dependencies) {
  const settingsRepository = dependencies.settingsRepository;
  const syncDatabaseToCloud = dependencies.syncDatabaseToCloud;
  const clock = dependencies.clock;
  const onError = dependencies.onError;

  let pollIntervalMs = Number(dependencies.pollIntervalMs);
  if (!Number.isInteger(pollIntervalMs) || pollIntervalMs <= 0) {
    pollIntervalMs = DEFAULT_POLL_INTERVAL_MS;
  }

  let timer = null;
  let running = false;

  async function tick() {
    if (running) {
      return false;
    }
    running = true;
    try {
      const settings = await settingsRepository.getSettings();
      const nowIso = clock.nowIso();
      if (!isSyncDue(settings, nowIso)) {
        return false;
      }
      await syncDatabaseToCloud();
      return true;
    } catch (error) {
      if (typeof onError === "function") {
        onError(error);
      } else {
        console.error("Scheduled cloud sync failed");
      }
      return false;
    } finally {
      running = false;
    }
  }

  function start() {
    if (timer) {
      return;
    }
    timer = setInterval(function onPollTick() {
      tick();
    }, pollIntervalMs);
    if (timer && typeof timer.unref === "function") {
      timer.unref();
    }
  }

  function stop() {
    if (!timer) {
      return;
    }
    clearInterval(timer);
    timer = null;
  }

  return {
    tick: tick,
    start: start,
    stop: stop
  };
}
