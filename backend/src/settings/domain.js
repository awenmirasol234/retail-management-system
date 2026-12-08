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
  store_name: "Retail Management System",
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

const TOGGLE_FIELDS = [
  { key: "sound_enabled", label: "Sound enabled" },
  { key: "show_cashier_on_receipt", label: "Show cashier on receipt" },
  { key: "cloud_sync_enabled", label: "Cloud sync enabled" }
];

const STRING_FIELDS = [
  "tagline",
  "address",
  "phone",
  "tax_number",
  "receipt_header",
  "receipt_footer"
];

function validateInputObject(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new ValidationError("Settings data is required");
  }
}

function validateStoreName(storeName) {
  if (typeof storeName !== "string" || storeName.trim().length === 0) {
    throw new ValidationError("Store name cannot be empty");
  }
  if (storeName.trim().length > 100) {
    throw new ValidationError("Store name cannot exceed 100 characters");
  }
}

function validateThreshold(thresholdValue) {
  const threshold = Number(thresholdValue);
  if (!Number.isInteger(threshold) || threshold < 0 || threshold > 10000) {
    throw new ValidationError("Default low stock threshold must be an integer between 0 and 10,000");
  }
}

function validateToggleFields(input) {
  for (const entry of TOGGLE_FIELDS) {
    if (input[entry.key] === undefined) {
      continue;
    }
    let flagValue = input[entry.key];
    if (typeof flagValue === "boolean") {
      if (flagValue) {
        flagValue = 1;
      } else {
        flagValue = 0;
      }
    }
    if (flagValue !== 0 && flagValue !== 1) {
      throw new ValidationError(entry.label + " must be 0 or 1");
    }
  }
}

function validateCloudSyncUrl(url) {
  if (url === undefined || url === null) {
    return;
  }
  if (typeof url !== "string") {
    throw new ValidationError("Cloud sync URL must be a string");
  }
  const trimmedUrl = url.trim();
  if (trimmedUrl.length > 500) {
    throw new ValidationError("Cloud sync URL cannot exceed 500 characters");
  }
  if (trimmedUrl.length === 0) {
    return;
  }
  let parsedUrl;
  try {
    parsedUrl = new URL(trimmedUrl);
  } catch {
    throw new ValidationError("Cloud sync URL must be a valid http or https URL");
  }
  if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
    throw new ValidationError("Cloud sync URL must use http or https");
  }
}

function validateStringFields(input) {
  for (const field of STRING_FIELDS) {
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

export function validateStoreSettings(input) {
  validateInputObject(input);
  if (input.store_name !== undefined) {
    validateStoreName(input.store_name);
  }
  if (input.default_low_stock_threshold !== undefined) {
    validateThreshold(input.default_low_stock_threshold);
  }
  validateToggleFields(input);
  if (input.cloud_sync_interval !== undefined) {
    if (
      typeof input.cloud_sync_interval !== "string" ||
      !VALID_CLOUD_SYNC_INTERVALS.includes(input.cloud_sync_interval)
    ) {
      throw new ValidationError("Cloud sync interval must be OFF, HOURLY, or DAILY");
    }
  }

  validateCloudSyncUrl(input.cloud_sync_url);
  validateStringFields(input);
}
