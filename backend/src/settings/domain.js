import { DomainError, ValidationError } from "../shared/errors.js";

export class DatabaseBackupUnavailableError extends DomainError {
  constructor() {
    super(
      "Database backup is only available for disk-based databases",
      "BACKUP_UNAVAILABLE",
      400
    );
    this.name = "DatabaseBackupUnavailableError";
  }
}

export class CloudSyncFailedError extends DomainError {
  constructor(message) {
    super(
      message || "Cloud sync upload failed",
      "CLOUD_SYNC_FAILED",
      502
    );
    this.name = "CloudSyncFailedError";
  }
}

export const VALID_CLOUD_SYNC_INTERVALS = ["OFF", "HOURLY", "DAILY"];

export const DEFAULT_STORE_SETTINGS = {
  id: "default",
  store_name: "Duane Store",
  tagline: "Quality goods & daily essentials",
  address: "",
  phone: "",
  tax_number: "",
  receipt_header: "Thank you for shopping with us!",
  receipt_footer: "Items sold are subject to store return policy. Please keep this receipt.",
  default_low_stock_threshold: 5,
  sound_enabled: 1,
  show_cashier_on_receipt: 1,
  cloud_sync_enabled: 0,
  cloud_sync_url: "",
  cloud_sync_interval: "OFF",
  cloud_sync_last_at: "",
  cloud_sync_last_status: "",
  cloud_sync_last_error: "",
  updated_at: "1970-01-01T00:00:00.000Z"
};

export function validateStoreSettings(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new ValidationError("Settings data is required");
  }

  if (input.store_name !== undefined) {
    if (typeof input.store_name !== "string" || input.store_name.trim().length === 0) {
      throw new ValidationError("Store name cannot be empty");
    }
    if (input.store_name.trim().length > 100) {
      throw new ValidationError("Store name cannot exceed 100 characters");
    }
  }

  if (input.default_low_stock_threshold !== undefined) {
    const threshold = Number(input.default_low_stock_threshold);
    if (!Number.isInteger(threshold) || threshold < 0 || threshold > 10000) {
      throw new ValidationError("Default low stock threshold must be an integer between 0 and 10,000");
    }
  }

  const toggleFields = [
    { key: "sound_enabled", label: "Sound enabled" },
    { key: "show_cashier_on_receipt", label: "Show cashier on receipt" },
    { key: "cloud_sync_enabled", label: "Cloud sync enabled" }
  ];
  for (let index = 0; index < toggleFields.length; index = index + 1) {
    const entry = toggleFields[index];
    if (input[entry.key] !== undefined) {
      let flagVal = input[entry.key];
      if (typeof flagVal === "boolean") {
        if (flagVal) {
          flagVal = 1;
        } else {
          flagVal = 0;
        }
      }
      if (flagVal !== 0 && flagVal !== 1) {
        throw new ValidationError(entry.label + " must be 0 or 1");
      }
    }
  }

  if (input.cloud_sync_interval !== undefined) {
    if (
      typeof input.cloud_sync_interval !== "string" ||
      !VALID_CLOUD_SYNC_INTERVALS.includes(input.cloud_sync_interval)
    ) {
      throw new ValidationError("Cloud sync interval must be OFF, HOURLY, or DAILY");
    }
  }

  if (input.cloud_sync_url !== undefined && input.cloud_sync_url !== null) {
    if (typeof input.cloud_sync_url !== "string") {
      throw new ValidationError("Cloud sync URL must be a string");
    }
    const trimmedUrl = input.cloud_sync_url.trim();
    if (trimmedUrl.length > 500) {
      throw new ValidationError("Cloud sync URL cannot exceed 500 characters");
    }
    if (trimmedUrl.length > 0) {
      let parsedUrl = null;
      try {
        parsedUrl = new URL(trimmedUrl);
      } catch {
        throw new ValidationError("Cloud sync URL must be a valid http or https URL");
      }
      if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
        throw new ValidationError("Cloud sync URL must use http or https");
      }
    }
  }

  const stringFields = [
    "tagline",
    "address",
    "phone",
    "tax_number",
    "receipt_header",
    "receipt_footer"
  ];
  for (let index = 0; index < stringFields.length; index = index + 1) {
    const field = stringFields[index];
    if (input[field] !== undefined && input[field] !== null) {
      if (typeof input[field] !== "string") {
        throw new ValidationError("Field " + field + " must be a string");
      }
      if (input[field].length > 500) {
        throw new ValidationError("Field " + field + " cannot exceed 500 characters");
      }
    }
  }
}
