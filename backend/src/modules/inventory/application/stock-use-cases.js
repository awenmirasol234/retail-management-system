import { fromMoneyInt, fromQuantityInt, toMoneyInt, toQuantityInt } from "../../../shared/domain/decimal.js";
import { NotFoundError, ValidationError } from "../../../shared/domain/errors.js";
import { normalizeOptionalText, requireNonEmptyText } from "../../../shared/domain/validation.js";
import { runInUnitOfWork } from "../../../shared/domain/ports.js";
import {
  INVENTORY_TRANSACTION_TYPES,
  calculateStockInBaseQuantity,
  createInventoryTransactionEntity,
  createProductEntity,
  isProductLowStock
} from "../domain/domain.js";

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

export function createListInventoryTransactionsUseCase(dependencies) {
  return async function execute(input) {
    const safeInput = input || {};
    const productId = requireNonEmptyText(safeInput.product_id, "product_id");
    return dependencies.inventoryTransactionRepository.listByProductId(productId);
  };
}
