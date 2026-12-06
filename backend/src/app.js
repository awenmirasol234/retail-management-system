import path from "node:path";
import express from "express";
import multer from "multer";
import { DomainError, ValidationError } from "./shared/errors.js";
import { createSecurityHeadersMiddleware } from "./shared/security-headers.js";
import { createCorsMiddleware } from "./shared/cors.js";
import { createDefaultIdGenerator, createSystemClock } from "./shared/ports.js";
import { createFeatureConfig, getFeatureCapabilities, requireFeature } from "./shared/features.js";
import { createSqliteUnitOfWork, openSqliteDatabase } from "./db/sqlite.js";
import {
  createSqliteCategoryRepository,
  createSqliteInventoryTransactionRepository,
  createSqliteProductRepository,
  createSqliteSellingOptionRepository,
  createSqliteSupplierRepository,
  createSqliteUnitRepository
} from "./inventory/sqlite-repo.js";
import {
  createAdjustStockUseCase,
  createExportProductsToCsvUseCase,
  createExportProductsToXlsxUseCase,
  createGenerateProductXlsxTemplateUseCase,
  createImportProductsFromCsvUseCase,
  createCreateCategoryUseCase,
  createCreateSupplierUseCase,
  createDeleteProductUseCase,
  createGetLowStockProductsUseCase,
  createGetProductUseCase,
  createListCategoriesUseCase,
  createListInventoryTransactionsUseCase,
  createListProductsUseCase,
  createListSellingOptionsUseCase,
  createListSuppliersUseCase,
  createListUnitsUseCase,
  createLookupBarcodeUseCase,
  createCreateProductUseCase,
  createSaveProductImageUseCase,
  createSaveSellingOptionUseCase,
  createStockInUseCase,
  createUpdateProductUseCase
} from "./inventory/use-cases.js";
import { createInventoryRouter } from "./inventory/routes.js";
import { createProductImageService } from "./inventory/image-service.js";
import { createSqliteSalesRepository } from "./sales/sqlite-repo.js";
import {
  createCalculateCartTotalsUseCase,
  createGetSaleUseCase,
  createListSalesUseCase,
  createProcessReturnUseCase,
  createProcessSaleUseCase
} from "./sales/use-cases.js";
import { createSalesRouter } from "./sales/routes.js";
import { createSqliteReportsRepository } from "./reports/sqlite-repo.js";
import {
  createGetCategorySalesUseCase,
  createGetDailyBreakdownUseCase,
  createGetReportsSummaryUseCase,
  createGetStockMovementReportUseCase,
  createGetTopProductsUseCase,
  createGetTransactionsReportUseCase
} from "./reports/use-cases.js";
import { createReportsRouter } from "./reports/routes.js";
import {
  createSqliteCreditTransactionRepository,
  createSqliteCustomerRepository
} from "./credit/sqlite-repo.js";
import {
  createCreateCustomerUseCase,
  createGetCustomerUseCase,
  createListCreditTransactionsUseCase,
  createListCustomersUseCase,
  createRecordPaymentUseCase,
  createUpdateCustomerUseCase
} from "./credit/use-cases.js";
import { createCreditRouter } from "./credit/routes.js";
import {
  createSqliteSessionRepository,
  createSqliteUserRepository
} from "./auth/sqlite-repo.js";
import {
  createChangePinUseCase,
  createCreateUserUseCase,
  createGetAuthStatusUseCase,
  createGetCurrentUserUseCase,
  createListUsersUseCase,
  createLoginUseCase,
  createLogoutUseCase,
  createSetupInitialOwnerUseCase,
  createUpdateUserUseCase
} from "./auth/use-cases.js";
import {
  createAuthMiddleware
} from "./auth/middleware.js";
import { createInMemoryRateLimiter } from "./auth/rate-limiter.js";
import {
  createAuthRouter,
  createUsersRouter
} from "./auth/routes.js";
import { ROLES } from "./auth/domain.js";
import {
  createSqliteCashMovementRepository,
  createSqliteShiftRepository
} from "./shifts/sqlite-repo.js";
import {
  createCloseShiftUseCase,
  createGetActiveShiftUseCase,
  createGetShiftUseCase,
  createListShiftsUseCase,
  createOpenShiftUseCase,
  createRecordCashMovementUseCase
} from "./shifts/use-cases.js";
import { createShiftsRouter } from "./shifts/routes.js";
import { createSqliteSettingsRepository } from "./settings/sqlite-repo.js";
import { createSqliteBackupService } from "./settings/sqlite-backup.js";
import { createAuthCrypto } from "./auth/crypto.js";
import {
  createCreateDatabaseBackupUseCase,
  createGetSettingsUseCase,
  createSyncDatabaseToCloudUseCase,
  createUpdateSettingsUseCase
} from "./settings/use-cases.js";
import {
  createCloudSyncScheduler,
  createHttpCloudSyncUploader
} from "./settings/cloud-sync.js";
import { createSettingsRouter } from "./settings/routes.js";
import { createSqliteExpenseRepository } from "./expenses/sqlite-repo.js";
import {
  createCreateExpenseUseCase,
  createDeleteExpenseUseCase,
  createGetExpenseUseCase,
  createListExpensesUseCase,
  createUpdateExpenseUseCase
} from "./expenses/use-cases.js";
import { createExpensesRouter } from "./expenses/routes.js";

function createErrorHandler() {
  return function handleError(error, request, response, next) {
    if (response.headersSent) {
      next(error);
      return;
    }

    if (error instanceof DomainError) {
      response.status(error.statusCode).json({
        error: {
          code: error.code,
          message: error.message
        }
      });
      return;
    }

    if (error instanceof multer.MulterError) {
      response.status(400).json({
        error: {
          code: "UPLOAD_ERROR",
          message: error.message
        }
      });
      return;
    }

    if (error instanceof SyntaxError && error.type === "entity.parse.failed") {
      response.status(400).json({
        error: {
          code: "VALIDATION_ERROR",
          message: "Request body must contain valid JSON"
        }
      });
      return;
    }

    console.error("Unhandled backend error", error);
    response.status(500).json({
      error: {
        code: "INTERNAL_ERROR",
        message: "Internal server error"
      }
    });
  };
}

function resolveEnforceAuth(config) {
  if (config.enforceAuth !== undefined) {
    if (typeof config.enforceAuth !== "boolean") {
      throw new ValidationError("enforceAuth must be a boolean");
    }
    return config.enforceAuth;
  }

  const environmentValue = process.env.ENFORCE_AUTH;
  if (environmentValue === undefined || environmentValue === "") {
    return true;
  }
  if (environmentValue === "true" || environmentValue === "1") {
    return true;
  }
  if (environmentValue === "false" || environmentValue === "0") {
    return false;
  }
  throw new ValidationError("ENFORCE_AUTH must use true or false (or 1 or 0) values");
}

function resolveCorsOrigin(config) {
  if (config.corsOrigin !== undefined) {
    return config.corsOrigin;
  }
  return process.env.CORS_ORIGIN;
}

export function createApp(options) {
  let config = options;
  if (!config) {
    config = {};
  }

  const enforceAuth = resolveEnforceAuth(config);
  const corsMiddleware = createCorsMiddleware({
    origins: resolveCorsOrigin(config)
  });
  const database = config.database || openSqliteDatabase(config.databasePath);
  const features = createFeatureConfig(config);
  const backendRoot = path.resolve(import.meta.dirname, "..");
  const uploadsDir = config.uploadsDir || path.join(backendRoot, "uploads");
  const idGenerator = config.idGenerator || createDefaultIdGenerator();
  const clock = config.clock || createSystemClock();
  const authCrypto = config.authCrypto || createAuthCrypto();
  const unitOfWork = createSqliteUnitOfWork(database);
  const productRepository = createSqliteProductRepository(database);
  const sellingOptionRepository = createSqliteSellingOptionRepository(database);
  const inventoryTransactionRepository = createSqliteInventoryTransactionRepository(database);
  const categoryRepository = createSqliteCategoryRepository(database);
  const supplierRepository = createSqliteSupplierRepository(database);
  const unitRepository = createSqliteUnitRepository(database);
  const customerRepository = createSqliteCustomerRepository(database);
  const creditTransactionRepository = createSqliteCreditTransactionRepository(database);
  const salesRepository = createSqliteSalesRepository(database);
  const reportsRepository = createSqliteReportsRepository(database);
  const userRepository = createSqliteUserRepository(database);
  const sessionRepository = createSqliteSessionRepository(database, authCrypto);
  const shiftRepository = createSqliteShiftRepository(database);
  const cashMovementRepository = createSqliteCashMovementRepository(database);
  const settingsRepository = createSqliteSettingsRepository(database, clock);
  const expenseRepository = createSqliteExpenseRepository(database);
  const databaseBackupService = createSqliteBackupService({
    database: database,
    databasePath: config.databasePath,
    idGenerator: idGenerator
  });
  const productImageService = createProductImageService({
    uploadsDir: uploadsDir,
    fetchImpl: config.fetch,
    dnsLookup: config.dnsLookup
  });
  const rateLimiter = createInMemoryRateLimiter({
    nowMilliseconds: clock.nowMilliseconds
  });

  const sharedDeps = {
    idGenerator: idGenerator,
    clock: clock,
    authCrypto: authCrypto,
    unitOfWork: unitOfWork,
    productRepository: productRepository,
    sellingOptionRepository: sellingOptionRepository,
    inventoryTransactionRepository: inventoryTransactionRepository,
    categoryRepository: categoryRepository,
    supplierRepository: supplierRepository,
    unitRepository: unitRepository,
    customerRepository: customerRepository,
    creditTransactionRepository: creditTransactionRepository,
    salesRepository: salesRepository,
    reportsRepository: reportsRepository,
    userRepository: userRepository,
    sessionRepository: sessionRepository,
    shiftRepository: shiftRepository,
    cashMovementRepository: cashMovementRepository,
    settingsRepository: settingsRepository,
    expenseRepository: expenseRepository,
    databaseBackupService: databaseBackupService,
    rateLimiter: rateLimiter,
    features: features
  };

  const inventoryUseCases = {
    createProduct: createCreateProductUseCase(sharedDeps),
    updateProduct: createUpdateProductUseCase(sharedDeps),
    deleteProduct: createDeleteProductUseCase(sharedDeps),
    saveSellingOption: createSaveSellingOptionUseCase(sharedDeps),
    stockIn: createStockInUseCase(sharedDeps),
    adjustStock: createAdjustStockUseCase(sharedDeps),
    getLowStockProducts: createGetLowStockProductsUseCase(sharedDeps),
    listProducts: createListProductsUseCase(sharedDeps),
    lookupBarcode: createLookupBarcodeUseCase(sharedDeps),
    getProduct: createGetProductUseCase(sharedDeps),
    listSellingOptions: createListSellingOptionsUseCase(sharedDeps),
    listInventoryTransactions: createListInventoryTransactionsUseCase(sharedDeps),
    listCategories: createListCategoriesUseCase(sharedDeps),
    createCategory: createCreateCategoryUseCase(sharedDeps),
    listSuppliers: createListSuppliersUseCase(sharedDeps),
    createSupplier: createCreateSupplierUseCase(sharedDeps),
    listUnits: createListUnitsUseCase(sharedDeps),
    exportProductsToCsv: createExportProductsToCsvUseCase(sharedDeps),
    exportProductsToXlsx: createExportProductsToXlsxUseCase(sharedDeps),
    generateProductXlsxTemplate: createGenerateProductXlsxTemplateUseCase(sharedDeps),
    importProductsFromCsv: createImportProductsFromCsvUseCase(sharedDeps)
  };
  inventoryUseCases.saveProductImage = createSaveProductImageUseCase({
    imageService: productImageService,
    updateProduct: inventoryUseCases.updateProduct
  });

  const salesUseCases = {
    calculateCartTotals: createCalculateCartTotalsUseCase(sharedDeps),
    processSale: createProcessSaleUseCase(sharedDeps),
    processReturn: createProcessReturnUseCase(sharedDeps),
    listSales: createListSalesUseCase(sharedDeps),
    getSale: createGetSaleUseCase(sharedDeps)
  };

  const reportsUseCases = {
    getSummary: createGetReportsSummaryUseCase(sharedDeps),
    getTopProducts: createGetTopProductsUseCase(sharedDeps),
    getDailyBreakdown: createGetDailyBreakdownUseCase(sharedDeps),
    getCategorySales: createGetCategorySalesUseCase(sharedDeps),
    getStockMovementReport: createGetStockMovementReportUseCase(sharedDeps),
    getTransactionsReport: createGetTransactionsReportUseCase(sharedDeps)
  };

  const creditUseCases = {
    createCustomer: createCreateCustomerUseCase(sharedDeps),
    updateCustomer: createUpdateCustomerUseCase(sharedDeps),
    getCustomer: createGetCustomerUseCase(sharedDeps),
    listCustomers: createListCustomersUseCase(sharedDeps),
    recordPayment: createRecordPaymentUseCase(sharedDeps),
    listCreditTransactions: createListCreditTransactionsUseCase(sharedDeps)
  };

  const shiftsUseCases = {
    openShift: createOpenShiftUseCase(sharedDeps),
    getActiveShift: createGetActiveShiftUseCase(sharedDeps),
    recordCashMovement: createRecordCashMovementUseCase(sharedDeps),
    closeShift: createCloseShiftUseCase(sharedDeps),
    getShift: createGetShiftUseCase(sharedDeps),
    listShifts: createListShiftsUseCase(sharedDeps)
  };

  const authUseCases = {
    getAuthStatus: createGetAuthStatusUseCase(sharedDeps),
    setupInitialOwner: createSetupInitialOwnerUseCase(sharedDeps),
    login: createLoginUseCase(sharedDeps),
    logout: createLogoutUseCase(sharedDeps),
    getCurrentUser: createGetCurrentUserUseCase(sharedDeps),
    createUser: createCreateUserUseCase(sharedDeps),
    updateUser: createUpdateUserUseCase(sharedDeps),
    listUsers: createListUsersUseCase(sharedDeps),
    changePin: createChangePinUseCase(sharedDeps)
  };

  const cloudSyncUploader = config.cloudSyncUploader || createHttpCloudSyncUploader();
  const syncDatabaseToCloudUseCase = createSyncDatabaseToCloudUseCase({
    settingsRepository: settingsRepository,
    databaseBackupService: databaseBackupService,
    cloudSyncUploader: cloudSyncUploader,
    clock: clock
  });

  const settingsUseCases = {
    getSettings: createGetSettingsUseCase(sharedDeps),
    updateSettings: createUpdateSettingsUseCase(sharedDeps),
    createDatabaseBackup: createCreateDatabaseBackupUseCase(sharedDeps),
    syncDatabaseToCloud: syncDatabaseToCloudUseCase
  };

  const expensesUseCases = {
    createExpense: createCreateExpenseUseCase(sharedDeps),
    updateExpense: createUpdateExpenseUseCase(sharedDeps),
    deleteExpense: createDeleteExpenseUseCase(sharedDeps),
    getExpense: createGetExpenseUseCase(sharedDeps),
    listExpenses: createListExpensesUseCase(sharedDeps)
  };

  const cloudSyncScheduler = createCloudSyncScheduler({
    settingsRepository: settingsRepository,
    syncDatabaseToCloud: syncDatabaseToCloudUseCase,
    clock: clock
  });
  if (config.databasePath && config.databasePath !== ":memory:") {
    cloudSyncScheduler.start();
  }

  const authMiddleware = createAuthMiddleware(authUseCases);

  const app = express();
  app.use(createSecurityHeadersMiddleware());
  app.use(corsMiddleware);
  app.use(express.json({ limit: "1mb" }));
  app.use("/uploads", express.static(uploadsDir));
  app.use(authMiddleware.authenticate);

  app.get("/api/health", function healthCheck(request, response) {
    response.json({ data: { status: "ok" } });
  });
  app.get("/api/capabilities", function capabilities(request, response) {
    response.json({ data: getFeatureCapabilities(features) });
  });

  app.use("/api/auth", createAuthRouter(authUseCases));
  app.use(
    "/api/users",
    requireFeature(features, "staffManagement"),
    createUsersRouter({
      useCases: authUseCases,
      authMiddleware: authMiddleware,
      enforceAuth: enforceAuth
    })
  );
  app.use("/api/customers", requireFeature(features, "customerCredit"));
  app.use("/api/shifts", requireFeature(features, "cashDrawer"));
  app.use("/api/settings/backup", requireFeature(features, "databaseBackup"));
  app.use("/api/settings/cloud-sync", requireFeature(features, "databaseBackup"));

  if (enforceAuth) {
    const requireAuthOrOwnerForWrite = function checkAuth(request, response, next) {
      if (request.method === "GET") {
        authMiddleware.requireAuth(request, response, next);
      } else {
        authMiddleware.requireRole([ROLES.OWNER])(request, response, next);
      }
    };

    app.use("/api/reports", authMiddleware.requireRole([ROLES.OWNER]));
    app.use("/api/sales", authMiddleware.requireAuth);
    app.use("/api/customers", authMiddleware.requireAuth);
    app.use("/api/products", requireAuthOrOwnerForWrite);
    app.use("/api/inventory", authMiddleware.requireRole([ROLES.OWNER]));
    app.use("/api/categories", requireAuthOrOwnerForWrite);
    app.use("/api/suppliers", requireAuthOrOwnerForWrite);
    app.use("/api/units", authMiddleware.requireAuth);
    app.use("/api/shifts", authMiddleware.requireAuth);
    app.use("/api/expenses", requireAuthOrOwnerForWrite);
    app.use("/api/settings/backup", authMiddleware.requireRole([ROLES.OWNER]));
    app.use("/api/settings", requireAuthOrOwnerForWrite);
  }

  app.use(
    "/api",
    createInventoryRouter({
      uploadsDir: uploadsDir,
      useCases: inventoryUseCases,
      fetch: config.fetch,
      dnsLookup: config.dnsLookup,
      features: features
    })
  );

  app.use(
    "/api",
    createSalesRouter({
      useCases: salesUseCases
    })
  );

  app.use(
    "/api",
    createReportsRouter({
      useCases: reportsUseCases
    })
  );

  app.use(
    "/api",
    createCreditRouter({
      useCases: creditUseCases
    })
  );

  app.use(
    "/api",
    createShiftsRouter({
      useCases: shiftsUseCases
    })
  );

  app.use(
    "/api",
    createSettingsRouter({
      useCases: settingsUseCases
    })
  );

  app.use(
    "/api",
    createExpensesRouter({
      useCases: expensesUseCases
    })
  );

  app.use(function handleNotFound(request, response) {
    response.status(404).json({
      error: {
        code: "NOT_FOUND",
        message: "Route not found"
      }
    });
  });

  app.use(createErrorHandler());

  return {
    app: app,
    database: database,
    repositories: {
      productRepository: productRepository,
      sellingOptionRepository: sellingOptionRepository,
      inventoryTransactionRepository: inventoryTransactionRepository,
      categoryRepository: categoryRepository,
      supplierRepository: supplierRepository,
      unitRepository: unitRepository,
      customerRepository: customerRepository,
      creditTransactionRepository: creditTransactionRepository,
      salesRepository: salesRepository,
      reportsRepository: reportsRepository,
      userRepository: userRepository,
      sessionRepository: sessionRepository,
      shiftRepository: shiftRepository,
      cashMovementRepository: cashMovementRepository,
      settingsRepository: settingsRepository,
      expenseRepository: expenseRepository
    },
    useCases: {
      inventory: inventoryUseCases,
      sales: salesUseCases,
      reports: reportsUseCases,
      credit: creditUseCases,
      auth: authUseCases,
      shifts: shiftsUseCases,
      settings: settingsUseCases,
      expenses: expensesUseCases,
      features: features,
      cloudSyncScheduler: cloudSyncScheduler
    }
  };
}
