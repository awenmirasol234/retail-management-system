import { DEFAULT_STORE_SETTINGS } from "./domain.js";

const CLOUD_SYNC_MIGRATIONS = [
  { name: "cloud_sync_enabled", sql: "ALTER TABLE store_settings ADD COLUMN cloud_sync_enabled INTEGER NOT NULL DEFAULT 0" },
  { name: "cloud_sync_url", sql: "ALTER TABLE store_settings ADD COLUMN cloud_sync_url TEXT NOT NULL DEFAULT ''" },
  { name: "cloud_sync_interval", sql: "ALTER TABLE store_settings ADD COLUMN cloud_sync_interval TEXT NOT NULL DEFAULT 'OFF'" },
  { name: "cloud_sync_last_at", sql: "ALTER TABLE store_settings ADD COLUMN cloud_sync_last_at TEXT NOT NULL DEFAULT ''" },
  { name: "cloud_sync_last_status", sql: "ALTER TABLE store_settings ADD COLUMN cloud_sync_last_status TEXT NOT NULL DEFAULT ''" },
  { name: "cloud_sync_last_error", sql: "ALTER TABLE store_settings ADD COLUMN cloud_sync_last_error TEXT NOT NULL DEFAULT ''" }
];

function ensureCloudSyncColumns(database) {
  const columns = database.prepare("PRAGMA table_info(store_settings)").all();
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

  return {
    async getSettings() {
      const statement = database.prepare(
        "SELECT * FROM store_settings WHERE id = 'default' LIMIT 1"
      );
      const row = statement.get();
      if (row) {
        return mapRowToEntity(row);
      }

      const now = clock.nowIso();
      const insert = database.prepare(`
        INSERT INTO store_settings (
          id, store_name, tagline, address, phone, tax_number,
          receipt_header, receipt_footer, default_low_stock_threshold,
          sound_enabled, show_cashier_on_receipt,
          cloud_sync_enabled, cloud_sync_url, cloud_sync_interval,
          cloud_sync_last_at, cloud_sync_last_status, cloud_sync_last_error,
          updated_at
        ) VALUES (
          'default', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
        )
      `);
      insert.run(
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

      return mapRowToEntity(statement.get());
    },

    async saveSettings(settings) {
      const update = database.prepare(`
        INSERT INTO store_settings (
          id, store_name, tagline, address, phone, tax_number,
          receipt_header, receipt_footer, default_low_stock_threshold,
          sound_enabled, show_cashier_on_receipt,
          cloud_sync_enabled, cloud_sync_url, cloud_sync_interval,
          cloud_sync_last_at, cloud_sync_last_status, cloud_sync_last_error,
          updated_at
        ) VALUES (
          'default', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
        )
        ON CONFLICT(id) DO UPDATE SET
          store_name = excluded.store_name,
          tagline = excluded.tagline,
          address = excluded.address,
          phone = excluded.phone,
          tax_number = excluded.tax_number,
          receipt_header = excluded.receipt_header,
          receipt_footer = excluded.receipt_footer,
          default_low_stock_threshold = excluded.default_low_stock_threshold,
          sound_enabled = excluded.sound_enabled,
          show_cashier_on_receipt = excluded.show_cashier_on_receipt,
          cloud_sync_enabled = excluded.cloud_sync_enabled,
          cloud_sync_url = excluded.cloud_sync_url,
          cloud_sync_interval = excluded.cloud_sync_interval,
          cloud_sync_last_at = excluded.cloud_sync_last_at,
          cloud_sync_last_status = excluded.cloud_sync_last_status,
          cloud_sync_last_error = excluded.cloud_sync_last_error,
          updated_at = excluded.updated_at
      `);

      update.run(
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
