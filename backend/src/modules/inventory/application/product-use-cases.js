import { ConflictError, NotFoundError, ValidationError } from "../../../shared/domain/errors.js";
import {
  normalizeOptionalText,
  parseNonNegativeOffset,
  parsePositiveLimit,
  requireNonEmptyText
} from "../../../shared/domain/validation.js";
import { runInUnitOfWork } from "../../../shared/domain/ports.js";
import {
  INVENTORY_TRANSACTION_TYPES,
  createInventoryTransactionEntity,
  createProductEntity,
  createSellingOptionEntity
} from "../domain/domain.js";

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

      let fallbackOptionName = undefined;
      let fallbackBarcode = undefined;
      let fallbackQuantity = undefined;
      let fallbackPrice = undefined;
      let fallbackIsActive = undefined;
      if (existingOption) {
        fallbackOptionName = existingOption.option_name;
        fallbackBarcode = existingOption.barcode;
        fallbackQuantity = existingOption.quantity;
        fallbackPrice = existingOption.price;
        fallbackIsActive = existingOption.is_active;
      }
      const optionName = pickField(safeInput.option_name, fallbackOptionName);
      const barcodeInput = pickField(safeInput.barcode, fallbackBarcode);
      const quantity = pickField(safeInput.quantity, fallbackQuantity);
      const price = pickField(safeInput.price, fallbackPrice);
      const isActive = pickField(safeInput.is_active, fallbackIsActive);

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

export function createListProductsUseCase(dependencies) {
  return async function execute(input) {
    const safeInput = input || {};
    const limit = parsePositiveLimit(safeInput.limit, undefined, "limit");
    const offset = parseNonNegativeOffset(safeInput.offset, undefined, "offset");
    return dependencies.productRepository.listAll({ limit: limit, offset: offset });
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
