import express from "express";
import multer from "multer";
import { DomainError, ValidationError } from "../shared/errors.js";
import { requireFeature } from "../shared/features.js";
import { requireNonEmptyText, requireObjectBody, requireRouteParam } from "../shared/validation.js";
import { MAX_PRODUCT_IMAGE_SIZE_BYTES } from "./image-constants.js";

const ALLOWED_IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);

function createProductImageUpload() {
  return multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_PRODUCT_IMAGE_SIZE_BYTES },
    fileFilter(request, file, callback) {
      if (!ALLOWED_IMAGE_MIMES.has(file.mimetype)) {
        callback(new ValidationError("Only JPEG, PNG, and WebP images are allowed"));
        return;
      }
      callback(null, true);
    }
  });
}

export function createInventoryRouter(dependencies) {
  const router = express.Router();
  const upload = createProductImageUpload();

  const features = dependencies.features;
  function featureMiddleware(featureName) {
    if (!features) {
      return function featureEnabledByDefault(request, response, next) {
        next();
      };
    }
    return requireFeature(features, featureName);
  }

  router.get("/products", async function listProducts(request, response) {
    const products = await dependencies.useCases.listProducts();
    response.json({ data: products });
  });

  router.get("/products/export-csv", async function exportProductsCsv(request, response) {
    const csvContent = await dependencies.useCases.exportProductsToCsv();
    response.setHeader("Content-Type", "text/csv; charset=utf-8");
    response.setHeader("Content-Disposition", 'attachment; filename="products_inventory.csv"');
    response.send(csvContent);
  });

  router.get("/products/export-xlsx", async function exportProductsXlsx(request, response) {
    const xlsxBuffer = await dependencies.useCases.exportProductsToXlsx();
    response.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    response.setHeader(
      "Content-Disposition",
      'attachment; filename="products_inventory.xlsx"'
    );
    response.send(Buffer.from(xlsxBuffer));
  });

  router.get("/products/template-xlsx", async function downloadTemplateXlsx(request, response) {
    const xlsxBuffer = await dependencies.useCases.generateProductXlsxTemplate();
    response.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    response.setHeader(
      "Content-Disposition",
      'attachment; filename="product_import_template.xlsx"'
    );
    response.send(Buffer.from(xlsxBuffer));
  });

  const csvUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 }
  });

  router.post(
    ["/products/import-csv", "/products/import"],
    csvUpload.single("file"),
    async function importProductsFile(request, response) {
      if (!request.file) {
        throw new ValidationError("File is required under field name 'file'");
      }
      const filename = request.file.originalname || "";
      const lowerName = filename.toLowerCase();
      const isXlsx = lowerName.endsWith(".xlsx") || lowerName.endsWith(".xls");
      const isCsv = lowerName.endsWith(".csv");
      if (!isXlsx && !isCsv) {
        throw new ValidationError("Only Excel (.xlsx) and CSV (.csv) files are supported for product import");
      }

      let createdBy = "system";
      if (request.user && request.user.username) {
        createdBy = request.user.username;
      }
      const updateExisting =
        request.body &&
        (request.body.update_existing === "true" ||
          request.body.update_existing === true ||
          request.body.update_existing === "1");

      const acceptHeader = request.headers.accept || "";
      const wantsStream = acceptHeader.includes("application/x-ndjson");

      function writeStreamEvent(payload) {
        if (!wantsStream) {
          return;
        }
        response.write(JSON.stringify(payload) + "\n");
      }

      let onProgress = null;
      if (wantsStream) {
        response.status(200);
        response.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
        response.setHeader("Cache-Control", "no-cache");
        if (typeof response.flushHeaders === "function") {
          response.flushHeaders();
        }
        onProgress = function handleImportProgress(progress) {
          writeStreamEvent(Object.assign({ type: "progress" }, progress));
        };
      }

      try {
        let result;
        if (isXlsx) {
          result = await dependencies.useCases.importProductsFromCsv({
            fileBuffer: request.file.buffer,
            fileType: "xlsx",
            update_existing: updateExisting,
            created_by: createdBy,
            onProgress: onProgress
          });
        } else {
          const csvText = request.file.buffer.toString("utf-8");
          result = await dependencies.useCases.importProductsFromCsv({
            csvText: csvText,
            fileType: "csv",
            update_existing: updateExisting,
            created_by: createdBy,
            onProgress: onProgress
          });
        }

        if (dependencies.uploadsDir && Array.isArray(result.products)) {
          const imageProducts = result.products.filter(function hasRemoteImage(product) {
            return (
              product.image_url &&
              (product.image_url.startsWith("http://") || product.image_url.startsWith("https://"))
            );
          });
          for (let i = 0; i < imageProducts.length; i = i + 1) {
            const product = imageProducts[i];
            try {
              const updated = await dependencies.useCases.saveProductImage({
                product_id: product.product_id,
                url: product.image_url
              });
              product.image_url = updated.image_url;
            } catch {
              if (!Array.isArray(result.image_warnings)) {
                result.image_warnings = [];
              }
              result.image_warnings.push({
                product_id: product.product_id,
                message: "Product image could not be downloaded"
              });
            }
            if (wantsStream && imageProducts.length > 0) {
              const imgPercent = 95 + Math.round(((i + 1) / imageProducts.length) * 4);
              writeStreamEvent({
                type: "progress",
                stage: "importing",
                percent: imgPercent,
                processed: result.imported_count,
                total: result.imported_count
              });
            }
          }
        }

        if (wantsStream) {
          writeStreamEvent({
            type: "complete",
            stage: "completed",
            percent: 100,
            processed: result.imported_count,
            total: result.imported_count,
            data: result
          });
          response.end();
          return;
        }

        response.status(201).json({ data: result });
      } catch (error) {
        if (wantsStream) {
          let message = "Import failed";
          if (error instanceof DomainError) {
            message = error.message;
          }
          writeStreamEvent({
            type: "error",
            message: message
          });
          response.end();
          return;
        }
        throw error;
      }
    }
  );

  router.get("/products/low-stock", async function listLowStock(request, response) {
    const products = await dependencies.useCases.getLowStockProducts();
    response.json({ data: products });
  });

  router.get("/products/barcode/:barcode", async function lookupBarcode(request, response) {
    const match = await dependencies.useCases.lookupBarcode({
      barcode: requireRouteParam(request.params, "barcode")
    });
    response.json({ data: match });
  });

  router.get("/products/:productId", async function getProduct(request, response) {
    const product = await dependencies.useCases.getProduct({
      product_id: requireRouteParam(request.params, "productId")
    });
    response.json({ data: product });
  });

  router.post("/products", async function createProduct(request, response) {
    const body = requireObjectBody(request.body);
    let createdBy = body.created_by || "system";
    if (request.user && request.user.username) {
      createdBy = request.user.username;
    }
    const created = await dependencies.useCases.createProduct(
      Object.assign({}, body, { created_by: createdBy })
    );
    response.status(201).json({ data: created });
  });

  router.patch("/products/:productId", async function updateProduct(request, response) {
    const payload = Object.assign({}, requireObjectBody(request.body), {
      product_id: requireRouteParam(request.params, "productId")
    });
    const updated = await dependencies.useCases.updateProduct(payload);
    response.json({ data: updated });
  });

  router.delete("/products/:productId", async function deleteProduct(request, response) {
    const deleted = await dependencies.useCases.deleteProduct({
      product_id: requireRouteParam(request.params, "productId")
    });
    response.json({ data: deleted });
  });

  router.post(
    "/products/:productId/image",
    featureMiddleware("productImages"),
    upload.single("image"),
    async function uploadProductImage(request, response) {
      if (!request.file) {
        throw new ValidationError("Image file is required under field name 'image'");
      }
      const productId = requireRouteParam(request.params, "productId");
      const updated = await dependencies.useCases.saveProductImage({
        product_id: productId,
        buffer: request.file.buffer
      });
      response.json({ data: updated });
    }
  );

  router.post(
    "/products/:productId/image-url",
    featureMiddleware("productImages"),
    async function saveProductImageUrl(request, response) {
      const body = requireObjectBody(request.body);
      const url = requireNonEmptyText(body.url, "url");
      const productId = requireRouteParam(request.params, "productId");

      const updated = await dependencies.useCases.saveProductImage({
        product_id: productId,
        url: url
      });
      response.json({ data: updated });
    }
  );

  router.get(
    "/products/:productId/options",
    featureMiddleware("sellingOptions"),
    async function listSellingOptions(request, response) {
      const options = await dependencies.useCases.listSellingOptions({
        product_id: requireRouteParam(request.params, "productId")
      });
      response.json({ data: options });
    }
  );

  router.post(
    "/products/:productId/options",
    featureMiddleware("sellingOptions"),
    async function createOption(request, response) {
      const payload = Object.assign({}, requireObjectBody(request.body), {
        product_id: requireRouteParam(request.params, "productId")
      });
      const saved = await dependencies.useCases.saveSellingOption(payload);
      response.status(201).json({ data: saved });
    }
  );

  router.patch(
    "/products/:productId/options/:optionId",
    featureMiddleware("sellingOptions"),
    async function updateOption(request, response) {
      const payload = Object.assign({}, requireObjectBody(request.body), {
        product_id: requireRouteParam(request.params, "productId"),
        option_id: requireRouteParam(request.params, "optionId")
      });
      const saved = await dependencies.useCases.saveSellingOption(payload);
      response.json({ data: saved });
    }
  );

  router.get("/products/:productId/transactions", async function listInventoryTransactions(request, response) {
    const transactions = await dependencies.useCases.listInventoryTransactions({
      product_id: requireRouteParam(request.params, "productId")
    });
    response.json({ data: transactions });
  });

  router.post("/inventory/stock-in", async function stockIn(request, response) {
    const body = requireObjectBody(request.body);
    let createdBy = body.created_by || "system";
    if (request.user && request.user.username) {
      createdBy = request.user.username;
    }
    const result = await dependencies.useCases.stockIn(
      Object.assign({}, body, { created_by: createdBy })
    );
    response.status(201).json({ data: result });
  });

  router.post("/inventory/adjust", async function adjustStock(request, response) {
    const body = requireObjectBody(request.body);
    let createdBy = body.created_by || "system";
    if (request.user && request.user.username) {
      createdBy = request.user.username;
    }
    const result = await dependencies.useCases.adjustStock(
      Object.assign({}, body, { created_by: createdBy })
    );
    response.status(201).json({ data: result });
  });

  router.get(
    "/categories",
    featureMiddleware("catalogExtras"),
    async function listCategories(request, response) {
      const categories = await dependencies.useCases.listCategories();
      response.json({ data: categories });
    }
  );

  router.post(
    "/categories",
    featureMiddleware("catalogExtras"),
    async function createCategory(request, response) {
      const category = await dependencies.useCases.createCategory(requireObjectBody(request.body));
      response.status(201).json({ data: category });
    }
  );

  router.get(
    "/suppliers",
    featureMiddleware("catalogExtras"),
    async function listSuppliers(request, response) {
      const suppliers = await dependencies.useCases.listSuppliers();
      response.json({ data: suppliers });
    }
  );

  router.post(
    "/suppliers",
    featureMiddleware("catalogExtras"),
    async function createSupplier(request, response) {
      const supplier = await dependencies.useCases.createSupplier(requireObjectBody(request.body));
      response.status(201).json({ data: supplier });
    }
  );

  router.get("/units", async function listUnits(request, response) {
    const units = await dependencies.useCases.listUnits();
    response.json({ data: units });
  });

  return router;
}
