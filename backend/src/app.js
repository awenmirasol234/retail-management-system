import path from "node:path";
import express from "express";
import { createSecurityHeadersMiddleware } from "./shared/security-headers.js";
import { createErrorHandler } from "./shared/http-error-handler.js";
import { createCorsMiddleware } from "./shared/cors.js";
import { createDefaultIdGenerator, createSystemClock } from "./shared/ports.js";
import { createFeatureConfig, getFeatureCapabilities, requireFeature } from "./shared/features.js";
import { NotFoundError } from "./shared/errors.js";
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
  createCreateProductUseCase,
  createDeleteProductUseCase,
  createGetProductUseCase,
  createListProductsUseCase,
  createListSellingOptionsUseCase,
  createLookupBarcodeUseCase,
  createSaveProductImageUseCase,
  createSaveSellingOptionUseCase,
  createUpdateProductUseCase
} from "./inventory/product-use-cases.js";
import {
  createAdjustStockUseCase,
  createGetLowStockProductsUseCase,
  createListInventoryTransactionsUseCase,
  createStockInUseCase
} from "./inventory/stock-use-cases.js";
import {
  createCreateCategoryUseCase,
  createCreateSupplierUseCase,
  createListCategoriesUseCase,
  createListSuppliersUseCase,
  createListUnitsUseCase
} from "./inventory/catalog-use-cases.js";
import { createImportProductsFromCsvUseCase } from "./inventory/import-export-use-cases.js";
import {
  createExportProductsToCsvUseCase,
  createExportProductsToXlsxUseCase,
  createGenerateProductXlsxTemplateUseCase
} from "./inventory/export-use-cases.js";
import { createInventoryRouter } from "./inventory/routes.js";
import { createProductImageService } from "./inventory/image-service.js";
import { createSqliteSalesRepository } from "./sales/sqlite-repo.js";
import {
  createCalculateCartTotalsUseCase,
  createGetSaleUseCase,
  createListSalesUseCase,
  createProcessSaleUseCase
} from "./sales/sale-use-cases.js";
import { createProcessReturnUseCase } from "./sales/return-use-cases.js";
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
  createGetAuthStatusUseCase,
  createGetCurrentUserUseCase,
  createLoginUseCase,
  createLogoutUseCase,
  createSetupInitialOwnerUseCase
} from "./auth/use-cases.js";
import {
  createChangePinUseCase,
  createCreateUserUseCase,
  createListUsersUseCase,
  createUpdateUserUseCase
} from "./auth/user-use-cases.js";
import {
  createAuthMiddleware,
  createRequireAuthOrOwnerForWrite,
  createRequireOwnerForProductTransactions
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

function resolveCorsOrigin(config) {
  if (config.corsOrigin !== undefined) {
    return config.corsOrigin;
  }
  return process.env.CORS_ORIGIN;
}

function createRepositories(database, dependencies) {
  return {
    productRepository: createSqliteProductRepository(database),
    sellingOptionRepository: createSqliteSellingOptionRepository(database),
    inventoryTransactionRepository: createSqliteInventoryTransactionRepository(database),
    categoryRepository: createSqliteCategoryRepository(database),
    supplierRepository: createSqliteSupplierRepository(database),
    unitRepository: createSqliteUnitRepository(database),
    customerRepository: createSqliteCustomerRepository(database),
    creditTransactionRepository: createSqliteCreditTransactionRepository(database),
    salesRepository: createSqliteSalesRepository(database),
    reportsRepository: createSqliteReportsRepository(database),
    userRepository: createSqliteUserRepository(database),
    sessionRepository: createSqliteSessionRepository(database, dependencies.authCrypto),
    shiftRepository: createSqliteShiftRepository(database),
    cashMovementRepository: createSqliteCashMovementRepository(database),
    settingsRepository: createSqliteSettingsRepository(database, dependencies.clock),
    expenseRepository: createSqliteExpenseRepository(database)
  };
}

function createUseCases(sharedDeps, services) {
  const updateProduct = createUpdateProductUseCase(sharedDeps);
  const saveProductImage = createSaveProductImageUseCase({
    imageService: services.productImageService,
    updateProduct: updateProduct
  });
  const importProductsDeps = Object.assign({}, sharedDeps, {
    saveProductImage: saveProductImage
  });

  const syncDatabaseToCloudUseCase = createSyncDatabaseToCloudUseCase({
    settingsRepository: sharedDeps.settingsRepository,
    databaseBackupService: sharedDeps.databaseBackupService,
    cloudSyncUploader: services.cloudSyncUploader,
    clock: sharedDeps.clock
  });

  return {
    inventory: {
      createProduct: createCreateProductUseCase(sharedDeps),
      updateProduct: updateProduct,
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
      importProductsFromCsv: createImportProductsFromCsvUseCase(importProductsDeps),
      saveProductImage: saveProductImage
    },
    sales: {
      calculateCartTotals: createCalculateCartTotalsUseCase(sharedDeps),
      processSale: createProcessSaleUseCase(sharedDeps),
      processReturn: createProcessReturnUseCase(sharedDeps),
      listSales: createListSalesUseCase(sharedDeps),
      getSale: createGetSaleUseCase(sharedDeps)
    },
    reports: {
      getSummary: createGetReportsSummaryUseCase(sharedDeps),
      getTopProducts: createGetTopProductsUseCase(sharedDeps),
      getDailyBreakdown: createGetDailyBreakdownUseCase(sharedDeps),
      getCategorySales: createGetCategorySalesUseCase(sharedDeps),
      getStockMovementReport: createGetStockMovementReportUseCase(sharedDeps),
      getTransactionsReport: createGetTransactionsReportUseCase(sharedDeps)
    },
    credit: {
      createCustomer: createCreateCustomerUseCase(sharedDeps),
      updateCustomer: createUpdateCustomerUseCase(sharedDeps),
      getCustomer: createGetCustomerUseCase(sharedDeps),
      listCustomers: createListCustomersUseCase(sharedDeps),
      recordPayment: createRecordPaymentUseCase(sharedDeps),
      listCreditTransactions: createListCreditTransactionsUseCase(sharedDeps)
    },
    shifts: {
      openShift: createOpenShiftUseCase(sharedDeps),
      getActiveShift: createGetActiveShiftUseCase(sharedDeps),
      recordCashMovement: createRecordCashMovementUseCase(sharedDeps),
      closeShift: createCloseShiftUseCase(sharedDeps),
      getShift: createGetShiftUseCase(sharedDeps),
      listShifts: createListShiftsUseCase(sharedDeps)
    },
    auth: {
      getAuthStatus: createGetAuthStatusUseCase(sharedDeps),
      setupInitialOwner: createSetupInitialOwnerUseCase(sharedDeps),
      login: createLoginUseCase(sharedDeps),
      logout: createLogoutUseCase(sharedDeps),
      getCurrentUser: createGetCurrentUserUseCase(sharedDeps),
      createUser: createCreateUserUseCase(sharedDeps),
      updateUser: createUpdateUserUseCase(sharedDeps),
      listUsers: createListUsersUseCase(sharedDeps),
      changePin: createChangePinUseCase(sharedDeps)
    },
    settings: {
      getSettings: createGetSettingsUseCase(sharedDeps),
      updateSettings: createUpdateSettingsUseCase(sharedDeps),
      createDatabaseBackup: createCreateDatabaseBackupUseCase(sharedDeps),
      syncDatabaseToCloud: syncDatabaseToCloudUseCase
    },
    expenses: {
      createExpense: createCreateExpenseUseCase(sharedDeps),
      updateExpense: createUpdateExpenseUseCase(sharedDeps),
      deleteExpense: createDeleteExpenseUseCase(sharedDeps),
      getExpense: createGetExpenseUseCase(sharedDeps),
      listExpenses: createListExpensesUseCase(sharedDeps)
    }
  };
}

function configureRouteAccess(app, authMiddleware, features) {
  app.use("/api/customers", requireFeature(features, "customerCredit"));
  app.use("/api/shifts", requireFeature(features, "cashDrawer"));
  app.use("/api/settings/backup", requireFeature(features, "databaseBackup"));
  app.use("/api/settings/cloud-sync", requireFeature(features, "databaseBackup"));

  const requireAuthOrOwnerForWrite = createRequireAuthOrOwnerForWrite(authMiddleware);
  const requireOwnerForProductTransactions =
    createRequireOwnerForProductTransactions(authMiddleware);

  app.use("/api/reports", authMiddleware.requireRole([ROLES.OWNER]));
  app.use("/api/sales", authMiddleware.requireAuth);
  app.use("/api/customers", authMiddleware.requireAuth);
  app.use("/api/products/export-csv", authMiddleware.requireRole([ROLES.OWNER]));
  app.use("/api/products/export-xlsx", authMiddleware.requireRole([ROLES.OWNER]));
  app.use("/api/products", requireOwnerForProductTransactions);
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

function mountRouters(app, useCases, authMiddleware, config, features) {
  app.use("/api/auth", createAuthRouter(useCases.auth));
  app.use(
    "/api/users",
    createUsersRouter({
      useCases: useCases.auth,
      authMiddleware: authMiddleware
    })
  );

  configureRouteAccess(app, authMiddleware, features);

  app.use(
    "/api",
    createInventoryRouter({
      useCases: useCases.inventory,
      fetch: config.fetch,
      dnsLookup: config.dnsLookup,
      features: features
    })
  );
  app.use("/api", createSalesRouter({ useCases: useCases.sales }));
  app.use("/api", createReportsRouter({ useCases: useCases.reports }));
  app.use("/api", createCreditRouter({ useCases: useCases.credit }));
  app.use("/api", createShiftsRouter({ useCases: useCases.shifts }));
  app.use("/api", createSettingsRouter({ useCases: useCases.settings }));
  app.use("/api", createExpensesRouter({ useCases: useCases.expenses }));

  app.use(function handleNotFound(request, response, next) {
    next(new NotFoundError("Route not found"));
  });

  app.use(createErrorHandler());
}

export function createApp(options) {
  let config = options;
  if (!config) {
    config = {};
  }

  const database = config.database || openSqliteDatabase(config.databasePath);
  const features = createFeatureConfig(config);
  const backendRoot = path.resolve(import.meta.dirname, "..");
  const uploadsDir = config.uploadsDir || path.join(backendRoot, "uploads");
  const idGenerator = config.idGenerator || createDefaultIdGenerator();
  const clock = config.clock || createSystemClock();
  const authCrypto = config.authCrypto || createAuthCrypto();
  const repositories = createRepositories(database, {
    authCrypto: authCrypto,
    clock: clock
  });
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
  const cloudSyncUploader =
    config.cloudSyncUploader || createHttpCloudSyncUploader({ dnsLookup: config.dnsLookup });

  const sharedDeps = Object.assign(
    {
      idGenerator: idGenerator,
      clock: clock,
      authCrypto: authCrypto,
      unitOfWork: createSqliteUnitOfWork(database),
      databaseBackupService: databaseBackupService,
      rateLimiter: createInMemoryRateLimiter({ nowMilliseconds: clock.nowMilliseconds }),
      features: features,
      setupToken: config.setupToken || process.env.SETUP_TOKEN || ""
    },
    repositories
  );

  const useCases = createUseCases(sharedDeps, {
    productImageService: productImageService,
    cloudSyncUploader: cloudSyncUploader
  });

  const cloudSyncScheduler = createCloudSyncScheduler({
    settingsRepository: repositories.settingsRepository,
    syncDatabaseToCloud: useCases.settings.syncDatabaseToCloud,
    clock: clock
  });
  if (config.databasePath && config.databasePath !== ":memory:") {
    cloudSyncScheduler.start();
  }

  const authMiddleware = createAuthMiddleware(useCases.auth);
  const app = express();
  app.set("trust proxy", 1);
  app.use(createSecurityHeadersMiddleware());
  app.use(createCorsMiddleware({ origins: resolveCorsOrigin(config) }));
  app.use(express.json({ limit: "1mb" }));
  app.use("/uploads", express.static(uploadsDir));
  app.use(authMiddleware.authenticate);

  app.get("/api/health", function healthCheck(request, response) {
    response.json({ data: { status: "ok" } });
  });
  app.get("/api/capabilities", function capabilities(request, response) {
    response.json({ data: getFeatureCapabilities(features) });
  });

  mountRouters(app, useCases, authMiddleware, config, features);

  return {
    app: app,
    database: database,
    repositories: repositories,
    useCases: Object.assign({}, useCases, {
      features: features,
      cloudSyncScheduler: cloudSyncScheduler
    })
  };
}
