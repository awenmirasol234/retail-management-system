import { describe, expect, it } from "vitest";
import { ConflictError, ValidationError } from "../src/shared/errors.js";
import {
  calculateStockInBaseQuantity,
  createInventoryTransactionEntity,
  createProductEntity,
  createSellingOptionEntity,
  INVENTORY_TRANSACTION_TYPES,
  isProductLowStock
} from "../src/inventory/domain.js";
import {
  deleteProduct as _deleteProduct,
  createProduct as _createProduct,
  saveSellingOption
} from "../src/inventory/product-use-cases.js";
import {
  adjustStock as _adjustStock,
  getLowStockProducts,
  stockIn as _stockIn
} from "../src/inventory/stock-use-cases.js";

function createInMemoryInventoryDeps() {
  const products = new Map();
  const options = new Map();
  const transactions = [];
  let counter = 1;

  return {
    products: products,
    options: options,
    transactions: transactions,
    idGenerator: {
      nextId() {
        const idValue = "id-" + String(counter);
        counter = counter + 1;
        return idValue;
      }
    },
    clock: {
      nowIso() {
        return "2026-11-20T02:00:00.000Z";
      }
    },
    unitOfWork: {
      async run(work) {
        return work();
      }
    },
    productRepository: {
      async findById(productId) {
        return products.get(productId) || null;
      },
      async findByBarcode(barcode) {
        for (const product of products.values()) {
          if (product.barcode === barcode && product.deleted_at === null) {
            return product;
          }
        }
        return null;
      },
      async listAll() {
        return Array.from(products.values());
      },
      async save(product) {
        products.set(product.product_id, product);
      }
    },
    sellingOptionRepository: {
      async findById(optionId) {
        return options.get(optionId) || null;
      },
      async findByBarcode(barcode) {
        for (const option of options.values()) {
          if (option.barcode === barcode) {
            return option;
          }
        }
        return null;
      },
      async save(option) {
        options.set(option.option_id, option);
      }
    },
    inventoryTransactionRepository: {
      async save(transaction) {
        transactions.push(transaction);
      }
    }
  };
}

describe("inventory domain and use cases", function () {
  it("creates a product with image_url and enforces cross-table barcode uniqueness", async function () {
    const deps = createInMemoryInventoryDeps();
    const createProduct = function (input) { return _createProduct(deps, input); };
    const saveOption = function (input) { return saveSellingOption(deps, input); };

    const noodles = await createProduct({
      product_name: "Instant Noodles",
      barcode: "480001",
      image_url: "/uploads/products/noodles.png",
      base_unit: "piece",
      current_stock: 20,
      cost_price: 10,
      selling_price: 15,
      reorder_level: 10
    });

    expect(noodles.image_url).toBe("/uploads/products/noodles.png");
    expect(noodles.deleted_at).toBeNull();
    expect(deps.transactions.length).toBe(1);
    expect(deps.transactions[0].reference_number).toBe("INITIAL-STOCK");
    expect(deps.transactions[0].quantity).toBe(20);

    await expect(
      saveOption({
        product_id: noodles.product_id,
        option_name: "1 Box (40 pcs)",
        barcode: "480001",
        quantity: 40,
        price: 500
      })
    ).rejects.toThrow(ConflictError);

    const boxOption = await saveOption({
      product_id: noodles.product_id,
      option_name: "1 Box (40 pcs)",
      barcode: "480001-BOX",
      quantity: 40,
      price: 500
    });
    expect(boxOption.quantity).toBe(40);

    await expect(
      createProduct({
        product_name: "Other Product",
        barcode: "480001-BOX",
        base_unit: "piece",
        selling_price: 20
      })
    ).rejects.toThrow(ConflictError);
  });

  it("stocks in by bulk pack/box multiplier and updates cost_price to latest unit_cost", async function () {
    const deps = createInMemoryInventoryDeps();
    const createProduct = function (input) { return _createProduct(deps, input); };
    const saveOption = function (input) { return saveSellingOption(deps, input); };
    const stockIn = function (input) { return _stockIn(deps, input); };

    const noodles = await createProduct({
      product_name: "Instant Noodles",
      base_unit: "piece",
      current_stock: 10,
      cost_price: 10,
      selling_price: 15,
      reorder_level: 5
    });

    const boxOption = await saveOption({
      product_id: noodles.product_id,
      option_name: "1 Box",
      quantity: 40,
      price: 500
    });

    const result = await stockIn({
      product_id: noodles.product_id,
      option_id: boxOption.option_id,
      supplier_id: "sup-1",
      quantity: 2,
      unit_cost: 11.5,
      reference_number: "DR-001",
      created_by: "owner-1"
    });

    expect(result.product.current_stock).toBe(90);
    expect(result.product.cost_price).toBe(11.5);
    expect(result.transaction.transaction_type).toBe(INVENTORY_TRANSACTION_TYPES.STOCK_IN);
    expect(result.transaction.quantity).toBe(80);
    expect(result.transaction.unit_cost).toBe(11.5);
  });

  it("does not update a selling option through another product", async function () {
    const deps = createInMemoryInventoryDeps();
    const createProduct = function (input) { return _createProduct(deps, input); };
    const saveOption = function (input) { return saveSellingOption(deps, input); };

    const firstProduct = await createProduct({
      product_name: "First Product",
      base_unit: "piece",
      selling_price: 10
    });
    const secondProduct = await createProduct({
      product_name: "Second Product",
      base_unit: "piece",
      selling_price: 20
    });
    const option = await saveOption({
      product_id: firstProduct.product_id,
      option_name: "Box",
      quantity: 10,
      price: 90
    });

    await expect(
      saveOption({
        product_id: secondProduct.product_id,
        option_id: option.option_id,
        option_name: "Other Box",
        quantity: 5,
        price: 45
      })
    ).rejects.toThrow("does not belong to product");
    expect(deps.options.get(option.option_id).product_id).toBe(firstProduct.product_id);
  });

  it("enforces sign rules, remarks, and non-negative stock on AdjustStock", async function () {
    const deps = createInMemoryInventoryDeps();
    const createProduct = function (input) { return _createProduct(deps, input); };
    const adjustStock = function (input) { return _adjustStock(deps, input); };

    const rice = await createProduct({
      product_name: "Rice",
      base_unit: "kg",
      current_stock: 5,
      cost_price: 48,
      selling_price: 60,
      reorder_level: 10
    });

    await expect(
      adjustStock({
        product_id: rice.product_id,
        transaction_type: INVENTORY_TRANSACTION_TYPES.DAMAGED,
        quantity: 1,
        remarks: "Wet sack",
        created_by: "owner-1"
      })
    ).rejects.toThrow(ValidationError);

    await expect(
      adjustStock({
        product_id: rice.product_id,
        transaction_type: INVENTORY_TRANSACTION_TYPES.EXPIRED,
        quantity: -1,
        remarks: "",
        created_by: "owner-1"
      })
    ).rejects.toThrow(ValidationError);

    await expect(
      adjustStock({
        product_id: rice.product_id,
        transaction_type: INVENTORY_TRANSACTION_TYPES.DAMAGED,
        quantity: -6,
        remarks: "Spoiled",
        created_by: "owner-1"
      })
    ).rejects.toThrow(ValidationError);

    const adjusted = await adjustStock({
      product_id: rice.product_id,
      transaction_type: INVENTORY_TRANSACTION_TYPES.DAMAGED,
      quantity: -0.75,
      remarks: "Spilled sack",
      created_by: "owner-1"
    });
    expect(adjusted.product.current_stock).toBe(4.25);
  });

  it("soft-deletes products via deleted_at and excludes them from low-stock alerts", async function () {
    const deps = createInMemoryInventoryDeps();
    const createProduct = function (input) { return _createProduct(deps, input); };
    const deleteProduct = function (input) { return _deleteProduct(deps, input); };
    const getLowStock = function (input) { return getLowStockProducts(deps, input); };

    const water = await createProduct({
      product_name: "Bottled Water",
      base_unit: "piece",
      current_stock: 5,
      cost_price: 10,
      selling_price: 15,
      reorder_level: 10
    });

    const soda = await createProduct({
      product_name: "Soda",
      base_unit: "piece",
      current_stock: 2,
      cost_price: 12,
      selling_price: 18,
      reorder_level: 5
    });

    const deletedSoda = await deleteProduct({ product_id: soda.product_id });
    expect(deletedSoda.deleted_at).toBe("2026-11-20T02:00:00.000Z");
    expect(deletedSoda.is_active).toBe(false);

    const lowStock = await getLowStock();
    expect(lowStock.length).toBe(1);
    expect(lowStock[0].product_id).toBe(water.product_id);
  });

  it("validates product and selling option entities at the domain boundary", function () {
    const productInput = {
      product_id: "prod-1",
      product_name: "Rice",
      base_unit: "kg",
      current_stock: 5,
      cost_price: 10,
      selling_price: 20,
      reorder_level: 2,
      created_at: "now",
      updated_at: "now"
    };

    const product = createProductEntity(productInput);
    expect(product.current_stock).toBe(5);
    expect(product.reorder_level).toBe(2);

    expect(function () {
      createProductEntity(Object.assign({}, productInput, { current_stock: -1 }));
    }).toThrow(ValidationError);
    expect(function () {
      createProductEntity(Object.assign({}, productInput, { selling_price: 0 }));
    }).toThrow(ValidationError);
    expect(function () {
      createProductEntity(Object.assign({}, productInput, { reorder_level: -1 }));
    }).toThrow(ValidationError);

    const optionInput = {
      option_id: "opt-1",
      product_id: "prod-1",
      option_name: "1 sack",
      quantity: 1,
      price: 500,
      created_at: "now",
      updated_at: "now"
    };

    expect(createSellingOptionEntity(optionInput).price).toBe(500);
    expect(function () {
      createSellingOptionEntity(Object.assign({}, optionInput, { quantity: 0 }));
    }).toThrow(ValidationError);
    expect(function () {
      createSellingOptionEntity(Object.assign({}, optionInput, { price: 0 }));
    }).toThrow(ValidationError);
  });

  it("enforces inventory transaction sign and remarks rules", function () {
    const transactionInput = {
      transaction_id: "tx-1",
      product_id: "prod-1",
      transaction_type: INVENTORY_TRANSACTION_TYPES.STOCK_IN,
      quantity: 1,
      created_by: "owner",
      created_at: "now"
    };

    expect(createInventoryTransactionEntity(transactionInput).quantity).toBe(1);
    expect(function () {
      createInventoryTransactionEntity(Object.assign({}, transactionInput, { quantity: 0 }));
    }).toThrow(ValidationError);
    expect(function () {
      createInventoryTransactionEntity(
        Object.assign({}, transactionInput, {
          transaction_type: INVENTORY_TRANSACTION_TYPES.SALE,
          quantity: 1
        })
      );
    }).toThrow(ValidationError);
    expect(function () {
      createInventoryTransactionEntity(
        Object.assign({}, transactionInput, {
          transaction_type: INVENTORY_TRANSACTION_TYPES.ADJUSTMENT,
          quantity: 1,
          remarks: ""
        })
      );
    }).toThrow(ValidationError);
    expect(function () {
      createInventoryTransactionEntity(
        Object.assign({}, transactionInput, { transaction_type: "UNKNOWN" })
      );
    }).toThrow(ValidationError);

    const returnTransaction = createInventoryTransactionEntity(
      Object.assign({}, transactionInput, {
        transaction_type: INVENTORY_TRANSACTION_TYPES.RETURN,
        quantity: 1
      })
    );
    expect(returnTransaction.transaction_type).toBe(INVENTORY_TRANSACTION_TYPES.RETURN);

    const damagedTransaction = createInventoryTransactionEntity(
      Object.assign({}, transactionInput, {
        transaction_type: INVENTORY_TRANSACTION_TYPES.DAMAGED,
        quantity: -1,
        remarks: "Damaged item"
      })
    );
    expect(damagedTransaction.quantity).toBe(-1);

    const expiredTransaction = createInventoryTransactionEntity(
      Object.assign({}, transactionInput, {
        transaction_type: INVENTORY_TRANSACTION_TYPES.EXPIRED,
        quantity: -1,
        remarks: "Expired item"
      })
    );
    expect(expiredTransaction.quantity).toBe(-1);

    const adjustmentTransaction = createInventoryTransactionEntity(
      Object.assign({}, transactionInput, {
        transaction_type: INVENTORY_TRANSACTION_TYPES.ADJUSTMENT,
        quantity: 1,
        remarks: "Stock count correction"
      })
    );
    expect(adjustmentTransaction.quantity).toBe(1);
  });

  it("converts stock-in pack quantities and evaluates low-stock flags", function () {
    expect(calculateStockInBaseQuantity(3, 0.25)).toBe(0.75);
    expect(calculateStockInBaseQuantity(2)).toBe(2);
    expect(function () {
      calculateStockInBaseQuantity(0, 1);
    }).toThrow(ValidationError);
    expect(function () {
      calculateStockInBaseQuantity(1, 0);
    }).toThrow(ValidationError);

    const product = {
      current_stock: 5,
      reorder_level: 5,
      is_active: true,
      deleted_at: null
    };

    expect(isProductLowStock(product)).toBe(true);
    expect(isProductLowStock(Object.assign({}, product, { current_stock: 5.0001 }))).toBe(false);
    expect(isProductLowStock(Object.assign({}, product, { is_active: false }))).toBe(false);
    expect(
      isProductLowStock(Object.assign({}, product, { deleted_at: "2026-11-20T00:00:00.000Z" }))
    ).toBe(false);
  });
});
