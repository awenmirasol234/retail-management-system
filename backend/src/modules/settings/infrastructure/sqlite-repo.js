import { DEFAULT_STORE_SETTINGS } from "../domain/domain.js";
import { CLOUD_SYNC_MIGRATIONS, SETTINGS_QUERIES } from "./queries.js";

function ensureCloudSyncColumns(database) {
  const columns = database.prepare(SETTINGS_QUERIES.TABLE_INFO).all();
  const existing = new Set();
  for (let i = 0; i < columns.length; i = i + 1) {
    existing.add(columns[i].name);
  }
  for (let i = 0; i < CLOUD_SYNC_MIGRATIONS.length; i = i + 1) {
    const col = CLOUD_SYNC_MIGRATIONS[i];
    if (!existing.has(col.name)) {
      database.exec(col.sql);
    }
  }
}

export function createSqliteSettingsRepository(database, clock) {
  ensureCloudSyncColumns(database);

  function mapRowToEntity(row) {
    if (!row) {
      return null;
    }
    return {
      id: row.id,
      store_name: row.store_name,
      tagline: row.tagline || "",
      address: row.address || "",
      phone: row.phone || "",
      tax_number: row.tax_number || "",
      receipt_header: row.receipt_header || "",
      receipt_footer: row.receipt_footer || "",
      default_low_stock_threshold: Number(row.default_low_stock_threshold),
      sound_enabled: Number(row.sound_enabled),
      show_cashier_on_receipt: Number(row.show_cashier_on_receipt),
      cloud_sync_enabled: Number(row.cloud_sync_enabled || 0),
      cloud_sync_url: row.cloud_sync_url || "",
      cloud_sync_interval: row.cloud_sync_interval || "OFF",
      cloud_sync_last_at: row.cloud_sync_last_at || "",
      cloud_sync_last_status: row.cloud_sync_last_status || "",
      cloud_sync_last_error: row.cloud_sync_last_error || "",
      updated_at: row.updated_at
    };
  }

  const selectStmt = database.prepare(SETTINGS_QUERIES.SELECT_DEFAULT);
  const insertDefaultStmt = database.prepare(SETTINGS_QUERIES.INSERT_DEFAULT);
  const upsertStmt = database.prepare(SETTINGS_QUERIES.UPSERT);

  return {
    async getSettings() {
      const row = selectStmt.get();
      if (row) {
        return mapRowToEntity(row);
      }

      const now = clock.nowIso();
      insertDefaultStmt.run(
        DEFAULT_STORE_SETTINGS.store_name,
        DEFAULT_STORE_SETTINGS.tagline,
        DEFAULT_STORE_SETTINGS.address,
        DEFAULT_STORE_SETTINGS.phone,
        DEFAULT_STORE_SETTINGS.tax_number,
        DEFAULT_STORE_SETTINGS.receipt_header,
        DEFAULT_STORE_SETTINGS.receipt_footer,
        DEFAULT_STORE_SETTINGS.default_low_stock_threshold,
        DEFAULT_STORE_SETTINGS.sound_enabled,
        DEFAULT_STORE_SETTINGS.show_cashier_on_receipt,
        DEFAULT_STORE_SETTINGS.cloud_sync_enabled,
        DEFAULT_STORE_SETTINGS.cloud_sync_url,
        DEFAULT_STORE_SETTINGS.cloud_sync_interval,
        DEFAULT_STORE_SETTINGS.cloud_sync_last_at,
        DEFAULT_STORE_SETTINGS.cloud_sync_last_status,
        DEFAULT_STORE_SETTINGS.cloud_sync_last_error,
        now
      );

      return mapRowToEntity(selectStmt.get());
    },

    async saveSettings(settings) {
      upsertStmt.run(
        settings.store_name,
        settings.tagline || "",
        settings.address || "",
        settings.phone || "",
        settings.tax_number || "",
        settings.receipt_header || "",
        settings.receipt_footer || "",
        settings.default_low_stock_threshold,
        settings.sound_enabled,
        settings.show_cashier_on_receipt,
        Number(settings.cloud_sync_enabled || 0),
        settings.cloud_sync_url || "",
        settings.cloud_sync_interval || "OFF",
        settings.cloud_sync_last_at || "",
        settings.cloud_sync_last_status || "",
        settings.cloud_sync_last_error || "",
        settings.updated_at
      );

      return settings;
    }
  };
}
