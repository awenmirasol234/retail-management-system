import { fromQuantityInt, toQuantityInt } from "../shared/decimal.js";
import { ValidationError } from "../shared/errors.js";
import { normalizeBoolean } from "../shared/validation.js";
import { runInUnitOfWork } from "../shared/ports.js";
import { generateCsv, parseCsv } from "../shared/csv.js";
import { generateProductXlsxTemplate, generateProductsXlsx, parseXlsx } from "../shared/xlsx.js";
import {
  INVENTORY_TRANSACTION_TYPES,
  createCategoryEntity,
  createInventoryTransactionEntity,
  createProductEntity
} from "./domain.js";
import {
  PRODUCT_CSV_COLUMNS,
  validateProductCsvHeaders,
  validateProductCsvRows
} from "./csv-import-domain.js";

const PRODUCT_IMPORT_STRATEGIES = {
  csv: {
    parse(input) {
      const csvText = input.csvText;
      if (typeof csvText !== "string" || csvText.trim().length === 0) {
        throw new ValidationError("CSV file is empty. Please provide a valid CSV file with product data.");
      }
      return parseCsv(csvText);
    }
  },
  xlsx: {
    async parse(input) {
      if (!input.fileBuffer || input.fileBuffer.length === 0) {
        throw new ValidationError("Excel file is empty. Please provide a valid .xlsx file with product data.");
      }
      return parseXlsx(input.fileBuffer);
    }
  }
};

function parseProductImport(input) {
  let strategyName = "csv";
  if (input.fileType === "xlsx" || (input.fileBuffer && !input.csvText)) {
    strategyName = "xlsx";
  }
  return PRODUCT_IMPORT_STRATEGIES[strategyName].parse(input);
}

function emitImportProgress(onProgress, stage, percent, processed, total) {
  if (typeof onProgress !== "function") {
    return;
  }
  onProgress({
    stage: stage,
    percent: percent,
    processed: processed,
    total: total
  });
}

async function loadAllSellingOptions(dependencies, products) {
  if (!dependencies.sellingOptionRepository) {
    return [];
  }
  const optionArrays = await Promise.all(
    products.map(function listOptions(product) {
      return dependencies.sellingOptionRepository.listByProductId(product.product_id);
    })
  );
  let allOptions = [];
  for (let index = 0; index < optionArrays.length; index = index + 1) {
    allOptions = allOptions.concat(optionArrays[index]);
  }
  return allOptions;
}

function indexCategoriesByName(categories) {
  const categoryMap = new Map();
  for (let index = 0; index < categories.length; index = index + 1) {
    const category = categories[index];
    categoryMap.set(category.category_name.trim().toLowerCase(), category.category_id);
  }
  return categoryMap;
}

async function resolveImportCategoryId(dependencies, categoryMap, categoryName) {
  if (!categoryName) {
    return null;
  }
  const categoryKey = categoryName.trim().toLowerCase();
  if (categoryMap.has(categoryKey)) {
    return categoryMap.get(categoryKey);
  }

  const categoryId = dependencies.idGenerator.nextId();
  const category = createCategoryEntity({
    category_id: categoryId,
    category_name: categoryName.trim(),
    description: "Created via CSV import",
    is_active: true
  });
  await dependencies.categoryRepository.save(category);
  categoryMap.set(categoryKey, categoryId);
  return categoryId;
}

async function recordImportStockChange(dependencies, options) {
  const previousStockInt = toQuantityInt(options.previous_stock, "current_stock");
  const newStockInt = toQuantityInt(options.new_stock, "current_stock");
  if (!options.stock_provided || newStockInt === previousStockInt) {
    return;
  }

  const stockDiff = fromQuantityInt(newStockInt - previousStockInt);
  let transactionType = INVENTORY_TRANSACTION_TYPES.ADJUSTMENT;
  if (stockDiff > 0) {
    transactionType = INVENTORY_TRANSACTION_TYPES.STOCK_IN;
  }

  const stockTransaction = createInventoryTransactionEntity({
    transaction_id: dependencies.idGenerator.nextId(),
    product_id: options.product_id,
    supplier_id: null,
    option_id: null,
    transaction_type: transactionType,
    quantity: stockDiff,
    unit_cost: options.unit_cost,
    reference_number: "CSV-UPDATE",
    remarks:
      "Stock update from CSV import (was " +
      options.previous_stock +
      ", now " +
      options.new_stock +
      ")",
    created_by: options.created_by,
    created_at: options.now
  });
  await dependencies.inventoryTransactionRepository.save(stockTransaction);
}

function preferNonNull(incomingValue, fallbackValue) {
  if (incomingValue !== null) {
    return incomingValue;
  }
  return fallbackValue;
}

async function updateProductFromImport(dependencies, record, categoryId, now, createdBy) {
  const existing = record.existing_product;
  let nextStock = existing.current_stock;
  if (record.stock_provided) {
    nextStock = record.current_stock;
  }

  const updatedProduct = createProductEntity({
    product_id: existing.product_id,
    category_id: preferNonNull(categoryId, existing.category_id),
    product_name: record.product_name,
    barcode: preferNonNull(record.barcode, existing.barcode),
    description: preferNonNull(record.description, existing.description),
    image_url: preferNonNull(record.image_url, existing.image_url),
    base_unit: record.base_unit,
    current_stock: nextStock,
    cost_price: record.cost_price,
    selling_price: record.selling_price,
    reorder_level: record.reorder_level,
    allow_custom_amount: record.allow_custom_amount,
    is_active: record.is_active,
    deleted_at: null,
    created_at: existing.created_at || now,
    updated_at: now
  });
  await dependencies.productRepository.save(updatedProduct);

  await recordImportStockChange(dependencies, {
    product_id: existing.product_id,
    previous_stock: existing.current_stock,
    new_stock: nextStock,
    stock_provided: record.stock_provided,
    unit_cost: record.cost_price,
    created_by: createdBy,
    now: now
  });
  return updatedProduct;
}

async function createProductFromImport(dependencies, record, categoryId, now, createdBy) {
  const productId = dependencies.idGenerator.nextId();
  const product = createProductEntity({
    product_id: productId,
    category_id: categoryId,
    product_name: record.product_name,
    barcode: record.barcode,
    description: record.description,
    image_url: record.image_url,
    base_unit: record.base_unit,
    current_stock: record.current_stock,
    cost_price: record.cost_price,
    selling_price: record.selling_price,
    reorder_level: record.reorder_level,
    allow_custom_amount: record.allow_custom_amount,
    is_active: record.is_active,
    deleted_at: null,
    created_at: now,
    updated_at: now
  });
  await dependencies.productRepository.save(product);

  if (record.current_stock > 0) {
    const initialTransaction = createInventoryTransactionEntity({
      transaction_id: dependencies.idGenerator.nextId(),
      product_id: productId,
      supplier_id: null,
      option_id: null,
      transaction_type: INVENTORY_TRANSACTION_TYPES.STOCK_IN,
      quantity: record.current_stock,
      unit_cost: record.cost_price,
      reference_number: "CSV-IMPORT",
      remarks: "Initial inventory stock from CSV import",
      created_by: createdBy,
      created_at: now
    });
    await dependencies.inventoryTransactionRepository.save(initialTransaction);
  }
  return product;
}

export function createImportProductsFromCsvUseCase(dependencies) {
  return async function execute(input) {
    const safeInput = input || {};
    const onProgress = safeInput.onProgress;
    const updateExisting = normalizeBoolean(
      safeInput.update_existing,
      false,
      "update_existing"
    );
    const createdBy = safeInput.created_by || "system";
    const now = dependencies.clock.nowIso();

    emitImportProgress(onProgress, "reading", 5, 0, 0);
    const parsed = await parseProductImport(safeInput);

    if (parsed.headers.length === 0) {
      throw new ValidationError("File header is missing or empty.");
    }
    if (parsed.rowCount === 0) {
      throw new ValidationError("File contains no product data rows.");
    }

    // 2. Validate Headers
    validateProductCsvHeaders(parsed.headers);
    emitImportProgress(onProgress, "reading", 15, 0, parsed.rowCount);

    // 3. Fetch existing data for duplicate checks and category resolution
    emitImportProgress(onProgress, "validating", 20, 0, parsed.rowCount);
    const [existingProducts, existingCategories] = await Promise.all([
      dependencies.productRepository.listAll(),
      dependencies.categoryRepository.listAll()
    ]);

    // Also fetch selling options across products to check barcode collisions
    const allSellingOptions = await loadAllSellingOptions(dependencies, existingProducts);

    // 4. Validate all data rows (All-or-nothing check)
    const validatedRecords = validateProductCsvRows(
      parsed.rows,
      existingProducts,
      allSellingOptions,
      updateExisting
    );
    emitImportProgress(onProgress, "validating", 35, parsed.rowCount, parsed.rowCount);

    // 5. Category lookup map (case-insensitive name -> category_id)
    const categoryMap = indexCategoriesByName(existingCategories);

    // 6. Execute in atomic transaction
    const performImport = async function performImport() {
      let createdCount = 0;
      let updatedCount = 0;
      const resultProducts = [];
      const totalRecords = validatedRecords.length;
      const progressStep = Math.max(1, Math.floor(totalRecords / 30));

      emitImportProgress(onProgress, "importing", 35, 0, totalRecords);

      for (let i = 0; i < totalRecords; i = i + 1) {
        const record = validatedRecords[i];
        const categoryId = await resolveImportCategoryId(
          dependencies,
          categoryMap,
          record.category_name
        );

        let savedProduct = null;
        if (record.existing_product && updateExisting) {
          savedProduct = await updateProductFromImport(
            dependencies,
            record,
            categoryId,
            now,
            createdBy
          );
          updatedCount = updatedCount + 1;
        } else {
          savedProduct = await createProductFromImport(
            dependencies,
            record,
            categoryId,
            now,
            createdBy
          );
          createdCount = createdCount + 1;
        }
        resultProducts.push(savedProduct);

        const processed = i + 1;
        if (typeof onProgress === "function") {
          if (processed % progressStep === 0 || processed === totalRecords) {
            const percent = 35 + Math.round((processed / totalRecords) * 60);
            emitImportProgress(onProgress, "importing", percent, processed, totalRecords);
          }
          if (processed < totalRecords && processed % 50 === 0) {
            await new Promise(function yieldToLoop(resolve) {
              setImmediate(resolve);
            });
          }
        }
      }

      return {
        imported_count: createdCount + updatedCount,
        created_count: createdCount,
        updated_count: updatedCount,
        products: resultProducts
      };
    };

    return runInUnitOfWork(dependencies.unitOfWork, performImport);
  };
}

export function createExportProductsToCsvUseCase(dependencies) {
  return async function execute() {
    const [products, categories] = await Promise.all([
      dependencies.productRepository.listAll(),
      dependencies.categoryRepository.listAll()
    ]);

    const categoryMap = new Map();
    for (let c = 0; c < categories.length; c = c + 1) {
      const cat = categories[c];
      categoryMap.set(cat.category_id, cat.category_name);
    }

    const rows = [];
    for (let i = 0; i < products.length; i = i + 1) {
      const p = products[i];
      let catName = "";
      if (p.category_id && categoryMap.has(p.category_id)) {
        catName = categoryMap.get(p.category_id);
      }
      rows.push({
        product_name: p.product_name,
        barcode: p.barcode || "",
        category: catName,
        description: p.description || "",
        image_url: p.image_url || "",
        base_unit: p.base_unit,
        cost_price: p.cost_price,
        selling_price: p.selling_price,
        current_stock: p.current_stock,
        reorder_level: p.reorder_level,
        allow_custom_amount: Boolean(p.allow_custom_amount),
        is_active: Boolean(p.is_active)
      });
    }

    return generateCsv(PRODUCT_CSV_COLUMNS, rows);
  };
}

export function createGenerateProductXlsxTemplateUseCase(dependencies) {
  return async function execute() {
    const categories = await dependencies.categoryRepository.listAll();
    let units = [];
    if (dependencies.unitRepository) {
      units = await dependencies.unitRepository.listAll();
    }
    return generateProductXlsxTemplate({ categories: categories, units: units });
  };
}

export function createExportProductsToXlsxUseCase(dependencies) {
  return async function execute() {
    const products = await dependencies.productRepository.listAll();
    const categories = await dependencies.categoryRepository.listAll();
    let units = [];
    if (dependencies.unitRepository) {
      units = await dependencies.unitRepository.listAll();
    }
    return generateProductsXlsx({
      products: products,
      categories: categories,
      units: units
    });
  };
}
