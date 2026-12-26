import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  CloudSyncFailedError,
  DEFAULT_STORE_SETTINGS,
  validateStoreSettings
} from "../src/modules/settings/domain/domain.js";
import {
  createCloudSyncScheduler,
  createHttpCloudSyncUploader,
  getSyncIntervalMs,
  isSyncDue
} from "../src/modules/settings/infrastructure/cloud-sync.js";
import { createSyncDatabaseToCloudUseCase } from "../src/modules/settings/application/use-cases.js";

describe("Automated Cloud Sync (isolated unit tests)", function () {
  it("validates cloud sync settings fields", function () {
    expect(function () {
      validateStoreSettings({
        cloud_sync_enabled: 1,
        cloud_sync_url: "https://backup.example.com/upload",
        cloud_sync_interval: "HOURLY"
      });
    }).not.toThrow();

    expect(function () {
      validateStoreSettings({ cloud_sync_url: "ftp://invalid.example.com" });
    }).toThrow("Cloud sync URL must use https");

    expect(function () {
      validateStoreSettings({ cloud_sync_url: "http://backup.example.com/upload" });
    }).toThrow("Cloud sync URL must use https");

    expect(function () {
      validateStoreSettings({ cloud_sync_url: "not-a-url" });
    }).toThrow("Cloud sync URL must be a valid https URL");

    expect(function () {
      validateStoreSettings({ cloud_sync_interval: "WEEKLY" });
    }).toThrow("Cloud sync interval must be OFF, HOURLY, or DAILY");
  });

  it("calculates sync intervals and due state accurately", function () {
    expect(getSyncIntervalMs("OFF")).toBe(0);
    expect(getSyncIntervalMs("HOURLY")).toBe(3600000);
    expect(getSyncIntervalMs("DAILY")).toBe(86400000);

    expect(
      isSyncDue(
        Object.assign({}, DEFAULT_STORE_SETTINGS, {
          cloud_sync_enabled: 0,
          cloud_sync_url: "https://backup.example.com/upload",
          cloud_sync_interval: "HOURLY"
        }),
        "2026-11-30T10:00:00.000Z"
      )
    ).toBe(false);

    expect(
      isSyncDue(
        Object.assign({}, DEFAULT_STORE_SETTINGS, {
          cloud_sync_enabled: 1,
          cloud_sync_url: "https://backup.example.com/upload",
          cloud_sync_interval: "HOURLY",
          cloud_sync_last_at: ""
        }),
        "2026-11-30T10:00:00.000Z"
      )
    ).toBe(true);

    expect(
      isSyncDue(
        Object.assign({}, DEFAULT_STORE_SETTINGS, {
          cloud_sync_enabled: 1,
          cloud_sync_url: "https://backup.example.com/upload",
          cloud_sync_interval: "HOURLY",
          cloud_sync_last_at: "2026-11-30T09:30:00.000Z"
        }),
        "2026-11-30T10:00:00.000Z"
      )
    ).toBe(false);

    expect(
      isSyncDue(
        Object.assign({}, DEFAULT_STORE_SETTINGS, {
          cloud_sync_enabled: 1,
          cloud_sync_url: "https://backup.example.com/upload",
          cloud_sync_interval: "HOURLY",
          cloud_sync_last_at: "2026-11-30T08:59:00.000Z"
        }),
        "2026-11-30T10:00:00.000Z"
      )
    ).toBe(true);
  });

  it("uploads backup file via HTTP POST and surfaces HTTP failures", async function () {
    const tmpFile = path.join(os.tmpdir(), "cloud-sync-test-" + Date.now() + ".db");
    fs.writeFileSync(tmpFile, Buffer.from("SQLite format 3\0test"));

    try {
      const publicDnsLookup = async function lookupPublicHost() {
        return [{ address: "93.184.216.34" }];
      };
      const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
      const uploader = createHttpCloudSyncUploader({ fetchImpl: fetchMock, dnsLookup: publicDnsLookup });

      await uploader.uploadBackup({
        url: "https://backup.example.com/upload",
        filePath: tmpFile,
        filename: "storeflow-backup-2026-11-30.db",
        storeName: "Retail Management System",
        syncedAt: "2026-11-30T10:00:00.000Z"
      });

      expect(fetchMock).toHaveBeenCalledTimes(1);
      const callArgs = fetchMock.mock.calls[0];
      expect(callArgs[0]).toBe("https://backup.example.com/upload");
      expect(callArgs[1].method).toBe("POST");
      expect(callArgs[1].headers["X-Backup-Filename"]).toBe("storeflow-backup-2026-11-30.db");
      expect(Buffer.isBuffer(callArgs[1].body)).toBe(true);

      const failUploader = createHttpCloudSyncUploader({
        fetchImpl: vi.fn().mockResolvedValue({ ok: false, status: 503 }),
        dnsLookup: publicDnsLookup
      });
      await expect(
        failUploader.uploadBackup({
          url: "https://backup.example.com/upload",
          filePath: tmpFile,
          filename: "test.db"
        })
      ).rejects.toThrow(CloudSyncFailedError);

      const networkErrorUploader = createHttpCloudSyncUploader({
        fetchImpl: vi.fn().mockRejectedValue(new Error("private path: /data/store.db")),
        dnsLookup: publicDnsLookup
      });
      await expect(
        networkErrorUploader.uploadBackup({
          url: "https://backup.example.com/upload",
          filePath: tmpFile,
          filename: "test.db"
        })
      ).rejects.toThrow("Cloud sync upload failed");
    } finally {
      fs.unlinkSync(tmpFile);
    }
  });

  it("rejects non-https and private cloud sync URLs without calling fetch", async function () {
    const tmpFile = path.join(os.tmpdir(), "cloud-sync-test-" + Date.now() + ".db");
    fs.writeFileSync(tmpFile, Buffer.from("SQLite format 3\0test"));

    try {
      const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
      const uploader = createHttpCloudSyncUploader({ fetchImpl: fetchMock });

      await expect(
        uploader.uploadBackup({ url: "http://backup.example.com/upload", filePath: tmpFile, filename: "test.db" })
      ).rejects.toThrow(CloudSyncFailedError);

      await expect(
        uploader.uploadBackup({ url: "https://127.0.0.1/upload", filePath: tmpFile, filename: "test.db" })
      ).rejects.toThrow(CloudSyncFailedError);

      await expect(
        uploader.uploadBackup({ url: "https://localhost/upload", filePath: tmpFile, filename: "test.db" })
      ).rejects.toThrow(CloudSyncFailedError);

      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      fs.unlinkSync(tmpFile);
    }
  });

  it("records SUCCESS or FAILED status and always cleans up backup file", async function () {
    let stored = Object.assign({}, DEFAULT_STORE_SETTINGS, {
      cloud_sync_enabled: 1,
      cloud_sync_url: "https://backup.example.com/upload",
      cloud_sync_interval: "DAILY"
    });
    const settingsRepo = {
      async getSettings() {
        return stored;
      },
      async saveSettings(next) {
        stored = next;
        return next;
      }
    };
    const cleanupSpy = vi.fn();
    const backupService = {
      async createBackup() {
        return { path: "/tmp/fake.db", cleanup: cleanupSpy };
      }
    };

    const syncSuccess = createSyncDatabaseToCloudUseCase({
      settingsRepository: settingsRepo,
      databaseBackupService: backupService,
      cloudSyncUploader: { uploadBackup: vi.fn().mockResolvedValue(undefined) },
      clock: {
        nowIso: function () {
          return "2026-11-30T10:00:00.000Z";
        }
      }
    });

    const result = await syncSuccess();
    expect(result).toEqual({
      synced_at: "2026-11-30T10:00:00.000Z",
      status: "SUCCESS",
      filename: "storeflow-backup-2026-11-30.db"
    });
    expect(stored.cloud_sync_last_status).toBe("SUCCESS");
    expect(stored.cloud_sync_last_error).toBe("");
    expect(cleanupSpy).toHaveBeenCalledTimes(1);

    const syncFailure = createSyncDatabaseToCloudUseCase({
      settingsRepository: settingsRepo,
      databaseBackupService: backupService,
      cloudSyncUploader: {
        uploadBackup: vi.fn().mockRejectedValue(new CloudSyncFailedError("Endpoint offline"))
      },
      clock: {
        nowIso: function () {
          return "2026-11-30T11:00:00.000Z";
        }
      }
    });

    await expect(syncFailure()).rejects.toThrow("Endpoint offline");
    expect(stored.cloud_sync_last_status).toBe("FAILED");
    expect(stored.cloud_sync_last_error).toBe("Endpoint offline");
    expect(cleanupSpy).toHaveBeenCalledTimes(2);
  });

  it("scheduler ticks only when sync is due", async function () {
    const syncSpy = vi.fn().mockResolvedValue({ status: "SUCCESS" });
    let lastAt = "2026-11-30T09:50:00.000Z";
    const scheduler = createCloudSyncScheduler({
      settingsRepository: {
        async getSettings() {
          return Object.assign({}, DEFAULT_STORE_SETTINGS, {
            cloud_sync_enabled: 1,
            cloud_sync_url: "https://backup.example.com/upload",
            cloud_sync_interval: "HOURLY",
            cloud_sync_last_at: lastAt
          });
        }
      },
      syncDatabaseToCloud: syncSpy,
      clock: {
        nowIso: function () {
          return "2026-11-30T10:00:00.000Z";
        }
      }
    });

    const ranNotDue = await scheduler.tick();
    expect(ranNotDue).toBe(false);
    expect(syncSpy).not.toHaveBeenCalled();

    lastAt = "2026-11-30T08:00:00.000Z";
    const ranDue = await scheduler.tick();
    expect(ranDue).toBe(true);
    expect(syncSpy).toHaveBeenCalledTimes(1);
  });
});
