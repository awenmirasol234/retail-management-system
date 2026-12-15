import { ValidationError } from "../shared/errors.js";
import { MAX_IMAGE_URL_LENGTH, isAllowedProductImageUrl } from "./domain.js";

export const PRODUCT_CSV_COLUMNS = [
  "product_name",
  "barcode",
  "category",
  "description",
  "image_url",
  "base_unit",
  "cost_price",
  "selling_price",
  "current_stock",
  "reorder_level",
  "allow_custom_amount",
  "is_active"
];

export const REQUIRED_PRODUCT_CSV_COLUMNS = [
  "product_name",
  "base_unit",
  "selling_price"
];

const COMMON_UNIT_MAP = {
  pc: "Piece (pc)",
  pcs: "Piece (pc)",
  piece: "Piece (pc)",
  pieces: "Piece (pc)",
  "piece (pc)": "Piece (pc)",
  pack: "Pack",
  packs: "Pack",
  box: "Box",
  boxes: "Box",
  bottle: "Bottle",
  bottles: "Bottle",
  can: "Can",
  cans: "Can",
  sachet: "Sachet",
  sachets: "Sachet",
  kg: "Kilogram (kg)",
  kgs: "Kilogram (kg)",
  kilo: "Kilogram (kg)",
  kilos: "Kilogram (kg)",
  kilogram: "Kilogram (kg)",
  kilograms: "Kilogram (kg)",
  "kilogram (kg)": "Kilogram (kg)",
  g: "Gram (g)",
  gram: "Gram (g)",
  grams: "Gram (g)",
  "gram (g)": "Gram (g)",
  l: "Liter (L)",
  liter: "Liter (L)",
  liters: "Liter (L)",
  "liter (l)": "Liter (L)",
  ml: "Milliliter (mL)",
  milliliter: "Milliliter (mL)",
  milliliters: "Milliliter (mL)",
  "milliliter (ml)": "Milliliter (mL)"
};

export function normalizeBaseUnit(rawUnit) {
  if (typeof rawUnit !== "string") {
    return "";
  }
  const trimmed = rawUnit.trim();
  const lower = trimmed.toLowerCase();
  if (COMMON_UNIT_MAP[lower]) {
    return COMMON_UNIT_MAP[lower];
  }
  return trimmed;
}

function normalizeCsvHeaderKey(header) {
  const normalized = String(header).trim().toLowerCase();
  if (normalized === "category_name") {
    return "category";
  }
  return normalized;
}

export function validateProductCsvHeaders(rawHeaders) {
  if (!Array.isArray(rawHeaders) || rawHeaders.length === 0) {
    throw new ValidationError("CSV file header is missing or empty");
  }

  const normalizedHeaders = new Set();
  for (let i = 0; i < rawHeaders.length; i = i + 1) {
    normalizedHeaders.add(normalizeCsvHeaderKey(rawHeaders[i]));
  }

  const missingColumns = [];
  for (let r = 0; r < REQUIRED_PRODUCT_CSV_COLUMNS.length; r = r + 1) {
    const requiredCol = REQUIRED_PRODUCT_CSV_COLUMNS[r];
    if (!normalizedHeaders.has(requiredCol)) {
      missingColumns.push(requiredCol);
    }
  }

  if (missingColumns.length > 0) {
    throw new ValidationError(
      "Missing required CSV column(s): " +
        missingColumns.join(", ") +
        ". Required columns are: " +
        REQUIRED_PRODUCT_CSV_COLUMNS.join(", ")
    );
  }

  return true;
}

function parseOptionalCsvNumber(row, fieldName, rowNum, errors) {
  const rawValue = row[fieldName];
  if (rawValue === undefined || rawValue === null || String(rawValue).trim() === "") {
    return { value: 0, provided: false };
  }
  const parsed = Number(String(rawValue).replace(/,/g, "").trim());
  if (!Number.isFinite(parsed) || parsed < 0) {
    errors.push(
      "Row " + rowNum + ': "' + fieldName + '" must be a valid number greater than or equal to zero.'
    );
    return { value: 0, provided: true };
  }
  return { value: parsed, provided: true };
}

function parseCsvBoolean(value, defaultValue) {
  if (value === undefined || value === null || String(value).trim() === "") {
    return defaultValue;
  }
  const str = String(value).trim().toLowerCase();
  if (str === "true" || str === "yes" || str === "1" || str === "t") {
    return true;
  }
  if (str === "false" || str === "no" || str === "0" || str === "f") {
    return false;
  }
  return null;
}

function indexByBarcode(items, isIncluded) {
  const index = new Map();
  if (!Array.isArray(items)) {
    return index;
  }
  for (let itemIndex = 0; itemIndex < items.length; itemIndex = itemIndex + 1) {
    const item = items[itemIndex];
    if (item.barcode && isIncluded(item)) {
      index.set(item.barcode, item);
    }
  }
  return index;
}

function normalizeCsvRowKeys(rawRow) {
  const row = {};
  const keys = Object.keys(rawRow);
  for (let keyIndex = 0; keyIndex < keys.length; keyIndex = keyIndex + 1) {
    const key = keys[keyIndex];
    const normalizedKey = normalizeCsvHeaderKey(key);
    row[normalizedKey] = rawRow[key];
  }
  return row;
}

function readOptionalCsvText(value) {
  if (value === undefined || value === null) {
    return null;
  }
  const trimmed = String(value).trim();
  if (trimmed.length === 0) {
    return null;
  }
  return trimmed;
}

function validateCsvBarcode(options) {
  const barcode = options.barcode;
  if (barcode === null) {
    return;
  }
  if (barcode.length > 128) {
    options.errors.push(
      'Row ' + options.rowNum + ': "barcode" cannot exceed 128 characters.'
    );
    return;
  }

  if (options.fileBarcodes.has(barcode)) {
    options.errors.push(
      'Row ' +
        options.rowNum +
        ': Duplicate barcode "' +
        barcode +
        '" found in CSV (already used in row ' +
        options.fileBarcodes.get(barcode) +
        ")."
    );
  } else {
    options.fileBarcodes.set(barcode, options.rowNum);
  }

  const existingOption = options.existingOptionsByBarcode.get(barcode);
  if (existingOption) {
    options.errors.push(
      'Row ' +
        options.rowNum +
        ': Barcode "' +
        barcode +
        '" is already assigned to a selling option ("' +
        existingOption.option_name +
        '").'
    );
  }

  const existingProduct = options.existingProductsByBarcode.get(barcode);
  if (existingProduct && !options.updateExisting) {
    options.errors.push(
      'Row ' +
        options.rowNum +
        ': Barcode "' +
        barcode +
        '" is already assigned to an existing product ("' +
        existingProduct.product_name +
        '"). Check "Update existing products if barcode matches" to allow updating existing items.'
    );
  }
}

function validateCsvImageUrl(imageUrl, rowNum, errors) {
  if (imageUrl === null) {
    return;
  }
  if (imageUrl.length > MAX_IMAGE_URL_LENGTH) {
    errors.push('Row ' + rowNum + ': "image_url" cannot exceed 2048 characters.');
    return;
  }
  if (!isAllowedProductImageUrl(imageUrl)) {
    errors.push(
      'Row ' + rowNum + ': "image_url" must start with http://, https://, or a local / path.'
    );
  }
}

function finiteOrDefault(value, defaultValue) {
  if (Number.isFinite(value)) {
    return value;
  }
  return defaultValue;
}

export function validateProductCsvRows(parsedRows, existingProducts, existingOptions, updateExisting) {
  if (!Array.isArray(parsedRows) || parsedRows.length === 0) {
    throw new ValidationError("CSV file contains no product data rows");
  }

  const existingProductsByBarcode = indexByBarcode(
    existingProducts,
    function isLiveProduct(product) {
      return product.deleted_at === null;
    }
  );

  const existingOptionsByBarcode = indexByBarcode(
    existingOptions,
    function isActiveOption(option) {
      return option.is_active;
    }
  );

  const fileBarcodes = new Map();
  const errors = [];
  const validatedRecords = [];

  for (let i = 0; i < parsedRows.length; i = i + 1) {
    const rowNum = i + 2; // Line 1 is headers; line 2 is first data row
    const row = normalizeCsvRowKeys(parsedRows[i]);

    // 1. product_name (Required)
    const rawName = row["product_name"];
    let productName = "";
    if (typeof rawName === "string") {
      productName = rawName.trim();
    }
    if (productName.length === 0) {
      errors.push('Row ' + rowNum + ': "product_name" is required and cannot be empty.');
    } else if (productName.length > 255) {
      errors.push('Row ' + rowNum + ': "product_name" cannot exceed 255 characters.');
    }

    // 2. base_unit (Required)
    const rawUnit = row["base_unit"];
    const baseUnit = normalizeBaseUnit(rawUnit);
    if (!baseUnit || baseUnit.length === 0) {
      errors.push('Row ' + rowNum + ': "base_unit" is required and cannot be empty.');
    }

    // 3. selling_price (Required, number > 0)
    const rawSellingPrice = row["selling_price"];
    let sellingPrice = NaN;
    if (rawSellingPrice !== undefined && rawSellingPrice !== null && String(rawSellingPrice).trim() !== "") {
      sellingPrice = Number(String(rawSellingPrice).replace(/,/g, "").trim());
    }
    if (!Number.isFinite(sellingPrice) || sellingPrice <= 0) {
      errors.push('Row ' + rowNum + ': "selling_price" is required and must be a valid number greater than zero.');
    }

    // 4. cost_price (Optional, number >= 0, default 0)
    const costResult = parseOptionalCsvNumber(row, "cost_price", rowNum, errors);
    const costPrice = costResult.value;

    // 5. current_stock (Optional, number >= 0, default 0)
    const stockResult = parseOptionalCsvNumber(row, "current_stock", rowNum, errors);
    const currentStock = stockResult.value;
    const stockProvided = stockResult.provided;

    // 6. reorder_level (Optional, number >= 0, default 0)
    const reorderResult = parseOptionalCsvNumber(row, "reorder_level", rowNum, errors);
    const reorderLevel = reorderResult.value;

    // 7. allow_custom_amount (Optional, boolean, default false)
    const allowCustomAmount = parseCsvBoolean(row["allow_custom_amount"], false);
    if (allowCustomAmount === null) {
      errors.push('Row ' + rowNum + ': "allow_custom_amount" must be a boolean (true/false).');
    }

    // 8. is_active (Optional, boolean, default true)
    const isActive = parseCsvBoolean(row["is_active"], true);
    if (isActive === null) {
      errors.push('Row ' + rowNum + ': "is_active" must be a boolean (true/false).');
    }

    // 9. barcode (Optional string, unique if provided)
    const barcode = readOptionalCsvText(row["barcode"]);
    validateCsvBarcode({
      barcode: barcode,
      rowNum: rowNum,
      fileBarcodes: fileBarcodes,
      existingOptionsByBarcode: existingOptionsByBarcode,
      existingProductsByBarcode: existingProductsByBarcode,
      updateExisting: updateExisting,
      errors: errors
    });

    // Optional text columns
    const category = readOptionalCsvText(row["category"]);
    const description = readOptionalCsvText(row["description"]);
    const imageUrl = readOptionalCsvText(row["image_url"]);
    validateCsvImageUrl(imageUrl, rowNum, errors);

    let existingProduct = null;
    if (barcode !== null) {
      const matchedProduct = existingProductsByBarcode.get(barcode);
      if (matchedProduct) {
        existingProduct = matchedProduct;
      }
    }

    validatedRecords.push({
      product_name: productName,
      barcode: barcode,
      category_name: category,
      description: description,
      image_url: imageUrl,
      base_unit: baseUnit,
      cost_price: finiteOrDefault(costPrice, 0),
      selling_price: finiteOrDefault(sellingPrice, 0),
      current_stock: finiteOrDefault(currentStock, 0),
      stock_provided: stockProvided,
      reorder_level: finiteOrDefault(reorderLevel, 0),
      allow_custom_amount: Boolean(allowCustomAmount),
      is_active: Boolean(isActive),
      existing_product: existingProduct
    });
  }

  if (errors.length > 0) {
    let errorWord = "error";
    if (errors.length > 1) {
      errorWord = "errors";
    }
    const errorTitle =
      "CSV import validation failed (" +
      errors.length +
      " " +
      errorWord +
      " found):";
    throw new ValidationError(errorTitle + "\n• " + errors.join("\n• "));
  }

  return validatedRecords;
}
