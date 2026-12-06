import { fromMoneyInt, fromQuantityInt, toMoneyInt, toQuantityInt } from "../shared/decimal.js";
import { ConflictError, NotFoundError, ValidationError } from "../shared/errors.js";
import {
  normalizeBoolean,
  normalizeOptionalText,
  requireNonEmptyText
} from "../shared/validation.js";
import { runInUnitOfWork } from "../shared/ports.js";
import { generateCsv, parseCsv } from "../shared/csv.js";
import { generateProductXlsxTemplate, generateProductsXlsx, parseXlsx } from "../shared/xlsx.js";
import {
  INVENTORY_TRANSACTION_TYPES,
  PRODUCT_CSV_COLUMNS,
  calculateStockInBaseQuantity,
  createCategoryEntity,
  createInventoryTransactionEntity,
  createProductEntity,
  createSellingOptionEntity,
  createSupplierEntity,
  isProductLowStock,
  validateProductCsvHeaders,
  validateProductCsvRows
} from "./domain.js";

async function assertBarcodeAvailable(dependencies, barcode, ignoreProductId, ignoreOptionId) {
  if (barcode === null) {
    return;
  }
  const existingProduct = await dependencies.productRepository.findByBarcode(barcode);
  if (existingProduct && existingProduct.deleted_at === null) {
    if (existingProduct.product_id !== ignoreProductId) {
      throw new ConflictError("Barcode is already assigned to another product: " + barcode);
    }
  }
  const existingOption = await dependencies.sellingOptionRepository.findByBarcode(barcode);
  if (existingOption && existingOption.option_id !== ignoreOptionId) {
    throw new ConflictError("Barcode is already assigned to a selling option: " + barcode);
  }
}

async function assertCategoryAvailable(dependencies, categoryId) {
  if (
    categoryId === null ||
    !dependencies.categoryRepository ||
    typeof dependencies.categoryRepository.findById !== "function"
  ) {
    return;
  }
  const category = await dependencies.categoryRepository.findById(categoryId);
  if (!category || !category.is_active) {
    throw new NotFoundError("Category not found: " + categoryId);
  }
}

async function assertSupplierAvailable(dependencies, supplierId) {
  if (
    supplierId === null ||
    !dependencies.supplierRepository ||
    typeof dependencies.supplierRepository.findById !== "function"
  ) {
    return;
  }
  const supplier = await dependencies.supplierRepository.findById(supplierId);
  if (!supplier || !supplier.is_active) {
    throw new NotFoundError("Supplier not found: " + supplierId);
  }
}

export function createCreateProductUseCase(dependencies) {
  return async function execute(input) {
    const safeInput = input || {};
    return runInUnitOfWork(dependencies.unitOfWork, async function saveNewProduct() {
      const now = dependencies.clock.nowIso();
      const barcode = normalizeOptionalText(safeInput.barcode, "barcode");
      const categoryId = normalizeOptionalText(safeInput.category_id, "category_id");
      await assertBarcodeAvailable(dependencies, barcode, null, null);
      await assertCategoryAvailable(dependencies, categoryId);

      const product = createProductEntity({
        product_id: dependencies.idGenerator.nextId(),
        category_id: categoryId,
        product_name: safeInput.product_name,
        barcode: barcode,
        description: safeInput.description,
        image_url: safeInput.image_url,
        base_unit: safeInput.base_unit,
        current_stock: safeInput.current_stock,
        cost_price: safeInput.cost_price,
        selling_price: safeInput.selling_price,
        reorder_level: safeInput.reorder_level,
        allow_custom_amount: safeInput.allow_custom_amount,
        is_active: safeInput.is_active,
        deleted_at: null,
        created_at: now,
        updated_at: now
      });

      await dependencies.productRepository.save(product);

      if (product.current_stock > 0) {
        const initialTransaction = createInventoryTransactionEntity({
          transaction_id: dependencies.idGenerator.nextId(),
          product_id: product.product_id,
          supplier_id: null,
          option_id: null,
          transaction_type: INVENTORY_TRANSACTION_TYPES.STOCK_IN,
          quantity: product.current_stock,
          unit_cost: product.cost_price,
          reference_number: "INITIAL-STOCK",
          remarks: "Initial inventory stock",
          created_by: safeInput.created_by || "system",
          created_at: now
        });
        await dependencies.inventoryTransactionRepository.save(initialTransaction);
      }

      return product;
    });
  };
}

function preferNonNull(incomingValue, fallbackValue) {
  if (incomingValue !== null) {
    return incomingValue;
  }
  return fallbackValue;
}

function pickField(incomingValue, fallbackValue) {
  if (incomingValue !== undefined) {
    return incomingValue;
  }
  return fallbackValue;
}

export function createUpdateProductUseCase(dependencies) {
  return async function execute(input) {
    const safeInput = input || {};
    return runInUnitOfWork(dependencies.unitOfWork, async function updateProduct() {
      const productId = requireNonEmptyText(safeInput.product_id, "product_id");
      const existing = await dependencies.productRepository.findById(productId);
      if (!existing || existing.deleted_at !== null) {
        throw new NotFoundError("Product not found: " + productId);
      }

      const nextBarcode = normalizeOptionalText(
        pickField(safeInput.barcode, existing.barcode),
        "barcode"
      );
      const categoryId = normalizeOptionalText(
        pickField(safeInput.category_id, existing.category_id),
        "category_id"
      );
      await assertCategoryAvailable(dependencies, categoryId);
      await assertBarcodeAvailable(dependencies, nextBarcode, existing.product_id, null);

      const updated = createProductEntity({
        product_id: existing.product_id,
        category_id: categoryId,
        product_name: pickField(safeInput.product_name, existing.product_name),
        barcode: nextBarcode,
        description: pickField(safeInput.description, existing.description),
        image_url: pickField(safeInput.image_url, existing.image_url),
        base_unit: pickField(safeInput.base_unit, existing.base_unit),
        current_stock: existing.current_stock,
        cost_price: pickField(safeInput.cost_price, existing.cost_price),
        selling_price: pickField(safeInput.selling_price, existing.selling_price),
        reorder_level: pickField(safeInput.reorder_level, existing.reorder_level),
        allow_custom_amount: pickField(safeInput.allow_custom_amount, existing.allow_custom_amount),
        is_active: pickField(safeInput.is_active, existing.is_active),
        deleted_at: null,
        created_at: existing.created_at,
        updated_at: dependencies.clock.nowIso()
      });

      await dependencies.productRepository.save(updated);
      return updated;
    });
  };
}

export function createSaveProductImageUseCase(dependencies) {
  return async function execute(input) {
    const safeInput = input || {};
    const productId = requireNonEmptyText(safeInput.product_id, "product_id");
    let storedImage;

    if (safeInput.buffer !== undefined) {
      if (!Buffer.isBuffer(safeInput.buffer)) {
        throw new ValidationError("Image buffer is required");
      }
      storedImage = await dependencies.imageService.storeProductImage(
        productId,
        safeInput.buffer
      );
    } else if (safeInput.url !== undefined) {
      const url = requireNonEmptyText(safeInput.url, "url");
      storedImage = await dependencies.imageService.storeRemoteProductImage(productId, url);
    } else {
      throw new ValidationError("Image file or URL is required");
    }

    try {
      return await dependencies.updateProduct({
        product_id: productId,
        image_url: storedImage.image_url
      });
    } catch (error) {
      await storedImage.cleanup();
      throw error;
    }
  };
}

export function createDeleteProductUseCase(dependencies) {
  return async function execute(input) {
    const safeInput = input || {};
    const productId = requireNonEmptyText(safeInput.product_id, "product_id");
    const existing = await dependencies.productRepository.findById(productId);
    if (!existing || existing.deleted_at !== null) {
      throw new NotFoundError("Product not found: " + productId);
    }

    const now = dependencies.clock.nowIso();
    const deleted = Object.assign({}, existing, {
      is_active: false,
      deleted_at: now,
      updated_at: now
    });

    await dependencies.productRepository.save(deleted);
    return deleted;
  };
}

export function createSaveSellingOptionUseCase(dependencies) {
  return async function execute(input) {
    const safeInput = input || {};
    return runInUnitOfWork(dependencies.unitOfWork, async function saveSellingOption() {
      const product = await dependencies.productRepository.findById(safeInput.product_id);
      if (!product || product.deleted_at !== null) {
        throw new NotFoundError("Product not found: " + safeInput.product_id);
      }

      const now = dependencies.clock.nowIso();
      let optionId = safeInput.option_id;
      let createdAt = now;
      let existingOption = null;
      if (optionId) {
        existingOption = await dependencies.sellingOptionRepository.findById(optionId);
        if (!existingOption) {
          throw new NotFoundError("Selling option not found: " + optionId);
        }
        if (existingOption.product_id !== product.product_id) {
          throw new ValidationError("Selling option does not belong to product");
        }
        createdAt = existingOption.created_at;
      } else {
        optionId = dependencies.idGenerator.nextId();
      }

      let optionName = safeInput.option_name;
      let barcodeInput = safeInput.barcode;
      let quantity = safeInput.quantity;
      let price = safeInput.price;
      let isActive = safeInput.is_active;
      if (existingOption) {
        if (optionName === undefined) {
          optionName = existingOption.option_name;
        }
        if (barcodeInput === undefined) {
          barcodeInput = existingOption.barcode;
        }
        if (quantity === undefined) {
          quantity = existingOption.quantity;
        }
        if (price === undefined) {
          price = existingOption.price;
        }
        if (isActive === undefined) {
          isActive = existingOption.is_active;
        }
      }

      const barcode = normalizeOptionalText(barcodeInput, "barcode");
      await assertBarcodeAvailable(dependencies, barcode, null, optionId);

      const option = createSellingOptionEntity({
        option_id: optionId,
        product_id: product.product_id,
        option_name: optionName,
        barcode: barcode,
        quantity: quantity,
        price: price,
        is_active: isActive,
        created_at: createdAt,
        updated_at: now
      });

      await dependencies.sellingOptionRepository.save(option);
      return option;
    });
  };
}

export function createStockInUseCase(dependencies) {
  return async function execute(input) {
    const safeInput = input || {};
    return runInUnitOfWork(dependencies.unitOfWork, async function runStockIn() {
      const product = await dependencies.productRepository.findById(safeInput.product_id);
      if (!product || product.deleted_at !== null) {
        throw new NotFoundError("Product not found: " + safeInput.product_id);
      }

      let optionQuantity = null;
      let optionId = null;
      if (safeInput.option_id) {
        const option = await dependencies.sellingOptionRepository.findById(safeInput.option_id);
        if (!option || option.product_id !== product.product_id) {
          throw new NotFoundError("Selling option not found for product: " + safeInput.option_id);
        }
        if (!option.is_active) {
          throw new ValidationError("Selling option is inactive: " + option.option_name);
        }
        optionQuantity = option.quantity;
        optionId = option.option_id;
      }

      const addedQuantity = calculateStockInBaseQuantity(safeInput.quantity, optionQuantity);
      const addedQuantityInt = toQuantityInt(addedQuantity, "added_quantity");
      const currentStockInt = toQuantityInt(product.current_stock, "current_stock");
      const updatedStock = fromQuantityInt(currentStockInt + addedQuantityInt);
      const supplierId = normalizeOptionalText(safeInput.supplier_id, "supplier_id");
      await assertSupplierAvailable(dependencies, supplierId);

      let nextCostPrice = product.cost_price;
      let transactionUnitCost = product.cost_price;
      if (safeInput.unit_cost !== undefined && safeInput.unit_cost !== null) {
        const parsedCostInt = toMoneyInt(safeInput.unit_cost, "unit_cost");
        nextCostPrice = fromMoneyInt(parsedCostInt);
        transactionUnitCost = nextCostPrice;
      }

      const now = dependencies.clock.nowIso();
      const updatedProduct = createProductEntity(
        Object.assign({}, product, {
          current_stock: updatedStock,
          cost_price: nextCostPrice,
          updated_at: now
        })
      );

      const transaction = createInventoryTransactionEntity({
        transaction_id: dependencies.idGenerator.nextId(),
        product_id: product.product_id,
        supplier_id: supplierId,
        option_id: optionId,
        transaction_type: INVENTORY_TRANSACTION_TYPES.STOCK_IN,
        quantity: addedQuantity,
        unit_cost: transactionUnitCost,
        reference_number: safeInput.reference_number,
        remarks: safeInput.remarks,
        created_by: safeInput.created_by,
        created_at: now
      });

      await dependencies.productRepository.save(updatedProduct);
      await dependencies.inventoryTransactionRepository.save(transaction);

      return {
        product: updatedProduct,
        transaction: transaction
      };
    });
  };
}

export function createAdjustStockUseCase(dependencies) {
  return async function execute(input) {
    const safeInput = input || {};
    return runInUnitOfWork(dependencies.unitOfWork, async function runAdjustStock() {
      const allowedTypes = new Set([
        INVENTORY_TRANSACTION_TYPES.ADJUSTMENT,
        INVENTORY_TRANSACTION_TYPES.DAMAGED,
        INVENTORY_TRANSACTION_TYPES.EXPIRED
      ]);
      if (!allowedTypes.has(safeInput.transaction_type)) {
        throw new ValidationError(
          "AdjustStock only supports ADJUSTMENT, DAMAGED, or EXPIRED"
        );
      }

      const product = await dependencies.productRepository.findById(safeInput.product_id);
      if (!product || product.deleted_at !== null) {
        throw new NotFoundError("Product not found: " + safeInput.product_id);
      }

      const now = dependencies.clock.nowIso();
      const transaction = createInventoryTransactionEntity({
        transaction_id: dependencies.idGenerator.nextId(),
        product_id: product.product_id,
        supplier_id: null,
        option_id: null,
        transaction_type: safeInput.transaction_type,
        quantity: safeInput.quantity,
        unit_cost: product.cost_price,
        reference_number: safeInput.reference_number,
        remarks: safeInput.remarks,
        created_by: safeInput.created_by,
        created_at: now
      });

      const currentStockInt = toQuantityInt(product.current_stock, "current_stock");
      const deltaInt = toQuantityInt(transaction.quantity, "quantity");
      const nextStockInt = currentStockInt + deltaInt;
      if (nextStockInt < 0) {
        throw new ValidationError("Stock adjustment cannot result in negative inventory");
      }

      const updatedProduct = createProductEntity(
        Object.assign({}, product, {
          current_stock: fromQuantityInt(nextStockInt),
          updated_at: now
        })
      );

      await dependencies.productRepository.save(updatedProduct);
      await dependencies.inventoryTransactionRepository.save(transaction);

      return {
        product: updatedProduct,
        transaction: transaction
      };
    });
  };
}

export function createGetLowStockProductsUseCase(dependencies) {
  return async function execute() {
    const products = await dependencies.productRepository.listAll();
    const lowStockProducts = [];
    for (let index = 0; index < products.length; index++) {
      const product = products[index];
      if (isProductLowStock(product)) {
        lowStockProducts.push(product);
      }
    }
    return lowStockProducts;
  };
}

export function createListProductsUseCase(dependencies) {
  return async function execute() {
    return dependencies.productRepository.listAll();
  };
}

export function createLookupBarcodeUseCase(dependencies) {
  return async function execute(input) {
    const safeInput = input || {};
    const barcode = requireNonEmptyText(safeInput.barcode, "barcode");
    const product = await dependencies.productRepository.findByBarcode(barcode);
    if (product && product.deleted_at === null && product.is_active) {
      const options = await dependencies.sellingOptionRepository.listByProductId(product.product_id);
      return {
        match_type: "PRODUCT",
        product: product,
        option: null,
        options: options
      };
    }

    const option = await dependencies.sellingOptionRepository.findByBarcode(barcode);
    if (option && option.is_active) {
      const parentProduct = await dependencies.productRepository.findById(option.product_id);
      if (parentProduct && parentProduct.deleted_at === null && parentProduct.is_active) {
        const options = await dependencies.sellingOptionRepository.listByProductId(
          parentProduct.product_id
        );
        return {
          match_type: "OPTION",
          product: parentProduct,
          option: option,
          options: options
        };
      }
    }

    throw new NotFoundError("No product or selling option matches barcode: " + barcode);
  };
}

export function createGetProductUseCase(dependencies) {
  return async function execute(input) {
    const safeInput = input || {};
    const product = await dependencies.productRepository.findById(safeInput.product_id);
    if (!product || product.deleted_at !== null) {
      throw new NotFoundError("Product not found: " + safeInput.product_id);
    }
    const options = await dependencies.sellingOptionRepository.listByProductId(product.product_id);
    return Object.assign({}, product, { selling_options: options });
  };
}

export function createListSellingOptionsUseCase(dependencies) {
  return async function execute(input) {
    const safeInput = input || {};
    const productId = requireNonEmptyText(safeInput.product_id, "product_id");
    return dependencies.sellingOptionRepository.listByProductId(productId);
  };
}

export function createListInventoryTransactionsUseCase(dependencies) {
  return async function execute(input) {
    const safeInput = input || {};
    const productId = requireNonEmptyText(safeInput.product_id, "product_id");
    return dependencies.inventoryTransactionRepository.listByProductId(productId);
  };
}

export function createListCategoriesUseCase(dependencies) {
  return async function execute() {
    return dependencies.categoryRepository.listAll();
  };
}

export function createCreateCategoryUseCase(dependencies) {
  return async function execute(input) {
    const safeInput = input || {};
    const category = createCategoryEntity(
      Object.assign({}, safeInput, { category_id: dependencies.idGenerator.nextId() })
    );
    await dependencies.categoryRepository.save(category);
    return category;
  };
}

export function createListSuppliersUseCase(dependencies) {
  return async function execute() {
    return dependencies.supplierRepository.listAll();
  };
}

export function createCreateSupplierUseCase(dependencies) {
  return async function execute(input) {
    const safeInput = input || {};
    const supplier = createSupplierEntity(
      Object.assign({}, safeInput, { supplier_id: dependencies.idGenerator.nextId() })
    );
    await dependencies.supplierRepository.save(supplier);
    return supplier;
  };
}

export function createListUnitsUseCase(dependencies) {
  return async function execute() {
    return dependencies.unitRepository.listAll();
  };
}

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
