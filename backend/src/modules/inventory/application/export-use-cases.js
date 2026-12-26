import { generateCsv } from "../../../shared/infrastructure/csv.js";
import { generateProductXlsxTemplate, generateProductsXlsx } from "../../../shared/infrastructure/xlsx.js";
import { PRODUCT_CSV_COLUMNS } from "../domain/csv-import-domain.js";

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
