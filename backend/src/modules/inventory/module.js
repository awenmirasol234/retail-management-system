import { ROLES } from "../auth/domain/domain.js";
import {
  createRequireAuthOrOwnerForWrite,
  createRequireOwnerForProductTransactions
} from "../auth/presentation/middleware.js";
import {
  createSqliteCategoryRepository,
  createSqliteInventoryTransactionRepository,
  createSqliteProductRepository,
  createSqliteSellingOptionRepository,
  createSqliteSupplierRepository,
  createSqliteUnitRepository
} from "./infrastructure/sqlite-repo.js";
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
} from "./application/product-use-cases.js";
import {
  createAdjustStockUseCase,
  createGetLowStockProductsUseCase,
  createListInventoryTransactionsUseCase,
  createStockInUseCase
} from "./application/stock-use-cases.js";
import {
  createCreateCategoryUseCase,
  createCreateSupplierUseCase,
  createListCategoriesUseCase,
  createListSuppliersUseCase,
  createListUnitsUseCase
} from "./application/catalog-use-cases.js";
import { createImportProductsFromCsvUseCase } from "./application/import-export-use-cases.js";
import {
  createExportProductsToCsvUseCase,
  createExportProductsToXlsxUseCase,
  createGenerateProductXlsxTemplateUseCase
} from "./application/export-use-cases.js";
import { createInventoryRouter } from "./presentation/routes.js";

export const inventoryModule = {
  key: "inventory",

  createRepositories(database) {
    return {
      productRepository: createSqliteProductRepository(database),
      sellingOptionRepository: createSqliteSellingOptionRepository(database),
      inventoryTransactionRepository: createSqliteInventoryTransactionRepository(database),
      categoryRepository: createSqliteCategoryRepository(database),
      supplierRepository: createSqliteSupplierRepository(database),
      unitRepository: createSqliteUnitRepository(database)
    };
  },

  createUseCases(sharedDeps, services) {
    const updateProduct = createUpdateProductUseCase(sharedDeps);
    const saveProductImage = createSaveProductImageUseCase({
      imageService: services.productImageService,
      updateProduct: updateProduct
    });
    const importProductsDeps = Object.assign({}, sharedDeps, {
      saveProductImage: saveProductImage
    });

    return {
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
    };
  },

  mount(app, context) {
    const authMiddleware = context.authMiddleware;
    const requireAuthOrOwnerForWrite = createRequireAuthOrOwnerForWrite(authMiddleware);
    const requireOwnerForProductTransactions =
      createRequireOwnerForProductTransactions(authMiddleware);

    app.use("/api/products/export-csv", authMiddleware.requireRole([ROLES.OWNER]));
    app.use("/api/products/export-xlsx", authMiddleware.requireRole([ROLES.OWNER]));
    app.use("/api/products", requireOwnerForProductTransactions);
    app.use("/api/products", requireAuthOrOwnerForWrite);
    app.use("/api/inventory", authMiddleware.requireRole([ROLES.OWNER]));
    app.use("/api/categories", requireAuthOrOwnerForWrite);
    app.use("/api/suppliers", requireAuthOrOwnerForWrite);
    app.use("/api/units", authMiddleware.requireAuth);

    app.use(
      "/api",
      createInventoryRouter({
        useCases: context.useCases,
        fetch: context.config.fetch,
        dnsLookup: context.config.dnsLookup,
        features: context.features
      })
    );
  }
};
