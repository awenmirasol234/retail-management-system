import { ROLES } from "../auth/domain.js";
import {
  requireAuth,
  requireAuthOrOwnerForWrite,
  requireOwnerForProductTransactions,
  requireRole
} from "../auth/middleware.js";
import {
  createSqliteCategoryRepository,
  createSqliteInventoryTransactionRepository,
  createSqliteProductRepository,
  createSqliteSellingOptionRepository,
  createSqliteSupplierRepository,
  createSqliteUnitRepository
} from "./sqlite-repo.js";
import {
  createProduct,
  deleteProduct,
  getProduct,
  listProducts,
  listSellingOptions,
  lookupBarcode,
  saveProductImage,
  saveSellingOption,
  updateProduct
} from "./product-use-cases.js";
import {
  adjustStock,
  getLowStockProducts,
  listInventoryTransactions,
  stockIn
} from "./stock-use-cases.js";
import {
  createCategory,
  createSupplier,
  listCategories,
  listSuppliers,
  listUnits
} from "./catalog-use-cases.js";
import { importProductsFromCsv } from "./import-export-use-cases.js";
import {
  exportProductsToCsv,
  exportProductsToXlsx,
  generateProductXlsxTemplate
} from "./export-use-cases.js";
import { createInventoryRouter } from "./routes.js";

export function createInventoryRepositories(database) {
  return {
    productRepository: createSqliteProductRepository(database),
    sellingOptionRepository: createSqliteSellingOptionRepository(database),
    inventoryTransactionRepository: createSqliteInventoryTransactionRepository(database),
    categoryRepository: createSqliteCategoryRepository(database),
    supplierRepository: createSqliteSupplierRepository(database),
    unitRepository: createSqliteUnitRepository(database)
  };
}

export function createInventoryUseCases(sharedDeps, productImageService) {
  const boundUpdateProduct = function (input) {
    return updateProduct(sharedDeps, input);
  };
  const saveImageDeps = {
    imageService: productImageService,
    updateProduct: boundUpdateProduct
  };
  const boundSaveProductImage = function (input) {
    return saveProductImage(saveImageDeps, input);
  };
  const importProductsDeps = Object.assign({}, sharedDeps, {
    saveProductImage: boundSaveProductImage
  });

  return {
    createProduct: function (input) { return createProduct(sharedDeps, input); },
    updateProduct: boundUpdateProduct,
    deleteProduct: function (input) { return deleteProduct(sharedDeps, input); },
    saveSellingOption: function (input) { return saveSellingOption(sharedDeps, input); },
    stockIn: function (input) { return stockIn(sharedDeps, input); },
    adjustStock: function (input) { return adjustStock(sharedDeps, input); },
    getLowStockProducts: function () { return getLowStockProducts(sharedDeps); },
    listProducts: function (input) { return listProducts(sharedDeps, input); },
    lookupBarcode: function (input) { return lookupBarcode(sharedDeps, input); },
    getProduct: function (input) { return getProduct(sharedDeps, input); },
    listSellingOptions: function (input) { return listSellingOptions(sharedDeps, input); },
    listInventoryTransactions: function (input) { return listInventoryTransactions(sharedDeps, input); },
    listCategories: function () { return listCategories(sharedDeps); },
    createCategory: function (input) { return createCategory(sharedDeps, input); },
    listSuppliers: function () { return listSuppliers(sharedDeps); },
    createSupplier: function (input) { return createSupplier(sharedDeps, input); },
    listUnits: function () { return listUnits(sharedDeps); },
    exportProductsToCsv: function () { return exportProductsToCsv(sharedDeps); },
    exportProductsToXlsx: function () { return exportProductsToXlsx(sharedDeps); },
    generateProductXlsxTemplate: function () { return generateProductXlsxTemplate(sharedDeps); },
    importProductsFromCsv: function (input) { return importProductsFromCsv(importProductsDeps, input); },
    saveProductImage: boundSaveProductImage
  };
}

export function mountInventoryRoutes(app, context) {
  app.use("/api/products/export-csv", requireRole([ROLES.OWNER]));
  app.use("/api/products/export-xlsx", requireRole([ROLES.OWNER]));
  app.use("/api/products/template-xlsx", requireRole([ROLES.OWNER]));
  app.use("/api/products", requireOwnerForProductTransactions);
  app.use("/api/products", requireAuthOrOwnerForWrite);
  app.use("/api/inventory", requireRole([ROLES.OWNER]));
  app.use("/api/categories", requireAuthOrOwnerForWrite);
  app.use("/api/suppliers", requireAuthOrOwnerForWrite);
  app.use("/api/units", requireAuth);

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
