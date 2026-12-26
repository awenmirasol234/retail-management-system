import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import multer from "multer";
import { describe, expect, it, vi } from "vitest";
import { openSqliteDatabase } from "../src/db/sqlite.js";
import { createDefaultIdGenerator, createSystemClock } from "../src/shared/domain/ports.js";
import { ValidationError } from "../src/shared/domain/errors.js";
import { fromSqliteBool, mapRows, toSqliteBool } from "../src/db/sqlite-mapping.js";
import { createErrorHandler } from "../src/shared/http/http-error-handler.js";
import {
  createRequireAuthOrOwnerForWrite,
  createRequireOwnerForProductTransactions,
  getRequestActor
} from "../src/modules/auth/presentation/middleware.js";
import { createHttpCloudSyncUploader } from "../src/modules/settings/infrastructure/cloud-sync.js";
import { CloudSyncFailedError } from "../src/modules/settings/domain/domain.js";
import {
  createCreateProductUseCase,
  createDeleteProductUseCase,
  createGetProductUseCase,
  createListProductsUseCase,
  createListSellingOptionsUseCase,
  createLookupBarcodeUseCase,
  createSaveProductImageUseCase,
  createSaveSellingOptionUseCase,
  createUpdateProductUseCase
} from "../src/modules/inventory/application/product-use-cases.js";
import {
  createAdjustStockUseCase,
  createGetLowStockProductsUseCase,
  createListInventoryTransactionsUseCase,
  createStockInUseCase
} from "../src/modules/inventory/application/stock-use-cases.js";
import {
  createCreateCategoryUseCase,
  createCreateSupplierUseCase,
  createListCategoriesUseCase,
  createListSuppliersUseCase,
  createListUnitsUseCase
} from "../src/modules/inventory/application/catalog-use-cases.js";
import { createImportProductsFromCsvUseCase } from "../src/modules/inventory/application/import-export-use-cases.js";
import {
  createExportProductsToCsvUseCase,
  createExportProductsToXlsxUseCase,
  createGenerateProductXlsxTemplateUseCase
} from "../src/modules/inventory/application/export-use-cases.js";
import {
  MAX_IMAGE_URL_LENGTH,
  isAllowedProductImageUrl
} from "../src/modules/inventory/domain/domain.js";
import {
  PRODUCT_CSV_COLUMNS,
  normalizeBaseUnit,
  validateProductCsvHeaders,
  validateProductCsvRows
} from "../src/modules/inventory/domain/csv-import-domain.js";
import { createProductImageUpload } from "../src/modules/inventory/presentation/image-upload.js";
import {
  createGetAuthStatusUseCase,
  createGetCurrentUserUseCase,
  createLoginUseCase,
  createLogoutUseCase,
  createSetupInitialOwnerUseCase
} from "../src/modules/auth/application/use-cases.js";
import {
  createChangePinUseCase,
  createCreateUserUseCase,
  createListUsersUseCase,
  createUpdateUserUseCase
} from "../src/modules/auth/application/user-use-cases.js";
import {
  createSqliteProductRepository,
  createSqliteSellingOptionRepository,
  createSqliteInventoryTransactionRepository
} from "../src/modules/inventory/infrastructure/sqlite-repo.js";
import { createSqliteSalesRepository } from "../src/modules/sales/infrastructure/sqlite-repo.js";
import {
  createSqliteCustomerRepository,
  createSqliteCreditTransactionRepository
} from "../src/modules/credit/infrastructure/sqlite-repo.js";
import { createSqliteShiftRepository } from "../src/modules/shifts/infrastructure/sqlite-repo.js";
import { createProcessSaleUseCase } from "../src/modules/sales/application/sale-use-cases.js";
import { createProcessReturnUseCase } from "../src/modules/sales/application/return-use-cases.js";
import {
  createCreateCustomerUseCase,
  createRecordPaymentUseCase
} from "../src/modules/credit/application/use-cases.js";

function createFakeResponse(headersSent) {
  return {
    headersSent: headersSent,
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    }
  };
}

function createFakeAuthMiddleware(calls) {
  return {
    requireAuth(request, response, next) {
      calls.push("requireAuth");
      next();
    },
    requireRole(roles) {
      calls.push("requireRole:" + roles.join(","));
      return function handleRole(request, response, next) {
        calls.push("roleHandler");
        next();
      };
    }
  };
}

function setupDepsWithoutUnitOfWork() {
  const database = openSqliteDatabase(":memory:");
  const deps = {
    idGenerator: createDefaultIdGenerator(),
    clock: createSystemClock(),
    productRepository: createSqliteProductRepository(database),
    sellingOptionRepository: createSqliteSellingOptionRepository(database),
    inventoryTransactionRepository: createSqliteInventoryTransactionRepository(database),
    salesRepository: createSqliteSalesRepository(database),
    customerRepository: createSqliteCustomerRepository(database),
    creditTransactionRepository: createSqliteCreditTransactionRepository(database),
    shiftRepository: createSqliteShiftRepository(database)
  };
  return deps;
}

describe("reorganization: sqlite-mapping helpers", function () {
  it("converts booleans to sqlite integers and back strictly", function () {
    expect(toSqliteBool(true)).toBe(1);
    expect(toSqliteBool(false)).toBe(0);
    expect(toSqliteBool(undefined)).toBe(0);
    expect(fromSqliteBool(1)).toBe(true);
    expect(fromSqliteBool(0)).toBe(false);
    expect(fromSqliteBool(2)).toBe(false);
  });

  it("maps rows through the mapper and handles empty input", function () {
    const mapped = mapRows([{ n: 1 }, { n: 2 }], function double(row) {
      return row.n * 2;
    });
    expect(mapped).toEqual([2, 4]);
    expect(mapRows([], function identity(row) { return row; })).toEqual([]);
  });
});

describe("reorganization: getRequestActor", function () {
  it("uses authenticated username and user id when present", function () {
    const actor = getRequestActor(
      { user: { username: "owner1", user_id: "user-1" } },
      "system"
    );
    expect(actor.created_by).toBe("owner1");
    expect(actor.actor_user_id).toBe("user-1");
  });

  it("falls back when there is no authenticated user", function () {
    const actor = getRequestActor({}, "cashier-9");
    expect(actor.created_by).toBe("cashier-9");
    expect(actor.actor_user_id).toBeNull();
  });

  it("keeps actor user id null when username is missing", function () {
    const actor = getRequestActor({ user: { user_id: "user-9" } }, "system");
    expect(actor.created_by).toBe("system");
    expect(actor.actor_user_id).toBeNull();
  });
});

describe("reorganization: extracted auth middleware factories", function () {
  it("requires auth for GET and owner role for writes", function () {
    const calls = [];
    const middleware = createRequireAuthOrOwnerForWrite(createFakeAuthMiddleware(calls));
    let nextCalls = 0;
    function next() {
      nextCalls = nextCalls + 1;
    }

    middleware({ method: "GET" }, {}, next);
    expect(calls).toEqual(["requireAuth"]);
    expect(nextCalls).toBe(1);

    calls.length = 0;
    middleware({ method: "POST" }, {}, next);
    expect(calls).toEqual(["requireRole:OWNER", "roleHandler"]);
    expect(nextCalls).toBe(2);
  });

  it("requires owner only for GET product transactions paths", function () {
    const calls = [];
    const middleware = createRequireOwnerForProductTransactions(createFakeAuthMiddleware(calls));
    let nextCalls = 0;
    function next() {
      nextCalls = nextCalls + 1;
    }

    middleware({ method: "GET", path: "/42/transactions" }, {}, next);
    expect(calls).toEqual(["requireRole:OWNER", "roleHandler"]);

    calls.length = 0;
    middleware({ method: "GET", path: "/42/transactions/" }, {}, next);
    expect(calls).toEqual(["requireRole:OWNER", "roleHandler"]);

    calls.length = 0;
    middleware({ method: "GET", path: "/42" }, {}, next);
    expect(calls).toEqual([]);
    expect(nextCalls).toBe(3);

    middleware({ method: "POST", path: "/42/transactions" }, {}, next);
    expect(calls).toEqual([]);
    expect(nextCalls).toBe(4);
  });
});

describe("reorganization: extracted http error handler", function () {
  it("returns domain error code, status, and message", function () {
    const handler = createErrorHandler();
    const response = createFakeResponse(false);
    handler(new ValidationError("name is required"), {}, response, function () {});
    expect(response.statusCode).toBe(400);
    expect(response.body).toEqual({
      error: { code: "VALIDATION_ERROR", message: "name is required" }
    });
  });

  it("returns upload error for multer errors", function () {
    const handler = createErrorHandler();
    const response = createFakeResponse(false);
    handler(new multer.MulterError("LIMIT_FILE_SIZE"), {}, response, function () {});
    expect(response.statusCode).toBe(400);
    expect(response.body.error.code).toBe("UPLOAD_ERROR");
  });

  it("returns validation error for malformed JSON bodies", function () {
    const handler = createErrorHandler();
    const response = createFakeResponse(false);
    const error = new SyntaxError("Unexpected token");
    error.type = "entity.parse.failed";
    handler(error, {}, response, function () {});
    expect(response.statusCode).toBe(400);
    expect(response.body).toEqual({
      error: {
        code: "VALIDATION_ERROR",
        message: "Request body must contain valid JSON"
      }
    });
  });

  it("delegates to next when headers are already sent", function () {
    const handler = createErrorHandler();
    const response = createFakeResponse(true);
    const originalError = new Error("boom");
    let nextError = null;
    handler(originalError, {}, response, function (passedError) {
      nextError = passedError;
    });
    expect(nextError).toBe(originalError);
    expect(response.statusCode).toBeNull();
  });

  it("hides internal error details behind a generic 500 response", function () {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(function () {});
    try {
      const handler = createErrorHandler();
      const response = createFakeResponse(false);
      handler(new Error("secret database path C:/private/store.db"), {}, response, function () {});
      expect(response.statusCode).toBe(500);
      expect(response.body).toEqual({
        error: { code: "INTERNAL_ERROR", message: "Internal server error" }
      });
      expect(JSON.stringify(response.body)).not.toContain("secret");
    } finally {
      consoleSpy.mockRestore();
    }
  });
});

describe("reorganization: cloud sync falsy response handling", function () {
  it("reports HTTP unknown when fetch resolves without a response", async function () {
    const tmpFile = path.join(os.tmpdir(), "cloud-sync-regression-" + Date.now() + ".db");
    fs.writeFileSync(tmpFile, Buffer.from("SQLite format 3\0test"));
    try {
      const uploader = createHttpCloudSyncUploader({
        fetchImpl: vi.fn().mockResolvedValue(undefined),
        dnsLookup: async function lookupPublicHost() {
          return [{ address: "93.184.216.34" }];
        }
      });
      const upload = uploader.uploadBackup({
        url: "https://backup.example.com/upload",
        filePath: tmpFile,
        filename: "store-backup.db",
        storeName: "Retail Management System",
        syncedAt: "2026-11-30T10:00:00.000Z"
      });
      await expect(upload).rejects.toThrow(CloudSyncFailedError);
      await expect(
        uploader.uploadBackup({
          url: "https://backup.example.com/upload",
          filePath: tmpFile,
          filename: "store-backup.db",
          storeName: "Retail Management System",
          syncedAt: "2026-11-30T10:00:00.000Z"
        })
      ).rejects.toThrow("HTTP unknown");
    } finally {
      fs.unlinkSync(tmpFile);
    }
  });
});

describe("reorganization: sales and credit run without a unit of work", function () {
  it("processes a cash sale and a return with no unitOfWork injected", async function () {
    const deps = setupDepsWithoutUnitOfWork();
    const createProduct = createCreateProductUseCase(deps);
    const processSale = createProcessSaleUseCase(deps);
    const processReturn = createProcessReturnUseCase(deps);

    const product = await createProduct({
      product_name: "Regression Rice",
      base_unit: "piece",
      current_stock: 5,
      cost_price: 20,
      selling_price: 100
    });

    const sale = await processSale({
      items: [{ product_id: product.product_id, quantity: 1 }],
      payment_method: "CASH",
      amount_paid: 100,
      created_by: "cashier"
    });
    expect(sale.sale.total_amount).toBe(100);

    const afterSale = await deps.productRepository.findById(product.product_id);
    expect(afterSale.current_stock).toBe(4);

    const returned = await processReturn({
      sale_id: sale.sale.sale_id,
      items: [{ sale_item_id: sale.items[0].sale_item_id, quantity: 1 }],
      remarks: "Regression return",
      created_by: "cashier"
    });
    expect(returned.return_record.total_refund_amount).toBe(100);

    const afterReturn = await deps.productRepository.findById(product.product_id);
    expect(afterReturn.current_stock).toBe(5);
  });

  it("records a credit payment with no unitOfWork injected", async function () {
    const deps = setupDepsWithoutUnitOfWork();
    const createCustomer = createCreateCustomerUseCase(deps);
    const recordPayment = createRecordPaymentUseCase(deps);

    const customer = await createCustomer({
      full_name: "Regression Tomas",
      credit_limit: 1000
    });
    const customerWithDebt = Object.assign({}, customer, { current_balance: 350 });
    await deps.customerRepository.save(customerWithDebt);

    const payment = await recordPayment({
      customer_id: customer.customer_id,
      amount: 150,
      remarks: "Regression payment",
      created_by: "owner"
    });
    expect(payment.customer.current_balance).toBe(200);
    expect(payment.credit_transaction.amount).toBe(150);
    expect(payment.credit_transaction.type).toBe("PAYMENT");
  });
});

describe("reorganization: split inventory modules", function () {
  it("exports every factory from the new product, stock, catalog, and import files", function () {
    const factories = [
      createCreateProductUseCase,
      createUpdateProductUseCase,
      createDeleteProductUseCase,
      createSaveProductImageUseCase,
      createSaveSellingOptionUseCase,
      createListProductsUseCase,
      createLookupBarcodeUseCase,
      createGetProductUseCase,
      createListSellingOptionsUseCase,
      createStockInUseCase,
      createAdjustStockUseCase,
      createGetLowStockProductsUseCase,
      createListInventoryTransactionsUseCase,
      createListCategoriesUseCase,
      createCreateCategoryUseCase,
      createListSuppliersUseCase,
      createCreateSupplierUseCase,
      createListUnitsUseCase,
      createImportProductsFromCsvUseCase,
      createExportProductsToCsvUseCase,
      createGenerateProductXlsxTemplateUseCase,
      createExportProductsToXlsxUseCase
    ];
    for (let index = 0; index < factories.length; index = index + 1) {
      expect(typeof factories[index]).toBe("function");
    }
    const upload = createProductImageUpload();
    expect(typeof upload.single).toBe("function");
    expect(typeof upload.array).toBe("function");
  });

  it("keeps the product image url rule exported from domain.js", function () {
    expect(MAX_IMAGE_URL_LENGTH).toBe(2048);
    expect(isAllowedProductImageUrl("https://example.com/rice.png")).toBe(true);
    expect(isAllowedProductImageUrl("/uploads/products/rice.png")).toBe(true);
    expect(isAllowedProductImageUrl("javascript:alert(1)")).toBe(false);
  });

  it("validates csv headers and rows from csv-import-domain.js", function () {
    expect(PRODUCT_CSV_COLUMNS).toContain("product_name");
    expect(PRODUCT_CSV_COLUMNS).toContain("selling_price");
    expect(normalizeBaseUnit("pc")).toBe("Piece (pc)");

    expect(function () {
      validateProductCsvHeaders([]);
    }).toThrow(ValidationError);
    expect(function () {
      validateProductCsvHeaders(["product_name", "base_unit", "selling_price"]);
    }).not.toThrow();

    const records = validateProductCsvRows(
      [
        {
          product_name: "Rice",
          base_unit: "pc",
          selling_price: "50",
          cost_price: "40",
          current_stock: "10"
        }
      ],
      [],
      [],
      false
    );
    expect(records.length).toBe(1);
    expect(records[0].base_unit).toBe("Piece (pc)");
    expect(records[0].selling_price).toBe(50);

    expect(function () {
      validateProductCsvRows(
        [{ product_name: "", base_unit: "pc", selling_price: "0" }],
        [],
        [],
        false
      );
    }).toThrow(ValidationError);
  });
});

describe("reorganization: split auth modules", function () {
  it("exports session factories from use-cases.js and user factories from user-use-cases.js", function () {
    const factories = [
      createGetAuthStatusUseCase,
      createSetupInitialOwnerUseCase,
      createLoginUseCase,
      createLogoutUseCase,
      createGetCurrentUserUseCase,
      createCreateUserUseCase,
      createUpdateUserUseCase,
      createListUsersUseCase,
      createChangePinUseCase
    ];
    for (let index = 0; index < factories.length; index = index + 1) {
      expect(typeof factories[index]).toBe("function");
    }
  });
});
