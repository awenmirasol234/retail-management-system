export const CLOUD_SYNC_MIGRATIONS = [
  {
    name: "cloud_sync_enabled",
    sql: "ALTER TABLE store_settings ADD COLUMN cloud_sync_enabled INTEGER NOT NULL DEFAULT 0"
  },
  {
    name: "cloud_sync_url",
    sql: "ALTER TABLE store_settings ADD COLUMN cloud_sync_url TEXT NOT NULL DEFAULT ''"
  },
  {
    name: "cloud_sync_interval",
    sql: "ALTER TABLE store_settings ADD COLUMN cloud_sync_interval TEXT NOT NULL DEFAULT 'OFF'"
  },
  {
    name: "cloud_sync_last_at",
    sql: "ALTER TABLE store_settings ADD COLUMN cloud_sync_last_at TEXT NOT NULL DEFAULT ''"
  },
  {
    name: "cloud_sync_last_status",
    sql: "ALTER TABLE store_settings ADD COLUMN cloud_sync_last_status TEXT NOT NULL DEFAULT ''"
  },
  {
    name: "cloud_sync_last_error",
    sql: "ALTER TABLE store_settings ADD COLUMN cloud_sync_last_error TEXT NOT NULL DEFAULT ''"
  }
];

export const SETTINGS_QUERIES = {
  TABLE_INFO: "PRAGMA table_info(store_settings)",
  SELECT_DEFAULT: "SELECT * FROM store_settings WHERE id = 'default' LIMIT 1",
  INSERT_DEFAULT: `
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
  `,
  UPSERT: `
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
  `
};

export function buildVacuumIntoSql(safeSqlPath) {
  return "VACUUM INTO '" + safeSqlPath + "'";
}
