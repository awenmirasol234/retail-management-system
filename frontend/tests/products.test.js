import { describe, expect, it } from "vitest";
import {
  buildRestockListRows,
  createEmptyProductForm,
  filterProducts,
  getStockBadgeTone,
  getStockLevel,
  PRODUCT_CATEGORIES,
  STOCK_LEVELS,
  validateImageUrl,
  validateProductFormField
} from "../src/products.js";

describe("stock levels", function () {
  it("marks out of stock when current stock is zero or negative", function () {
    expect(getStockLevel({ current_stock: 0, reorder_level: 5 })).toBe(STOCK_LEVELS.OUT);
    expect(getStockLevel({ current_stock: -1, reorder_level: 5 })).toBe(STOCK_LEVELS.OUT);
    expect(getStockLevel({ current_stock: "0", reorder_level: "5" })).toBe(STOCK_LEVELS.OUT);
  });

  it("marks low stock when stock is at or below reorder level", function () {
    expect(getStockLevel({ current_stock: 5, reorder_level: 5 })).toBe(STOCK_LEVELS.LOW);
    expect(getStockLevel({ current_stock: 2, reorder_level: 5 })).toBe(STOCK_LEVELS.LOW);
  });

  it("marks healthy stock when stock is above reorder level", function () {
    expect(getStockLevel({ current_stock: 10, reorder_level: 5 })).toBe(STOCK_LEVELS.HEALTHY);
  });

  it("treats missing and invalid stock values as out of stock", function () {
    expect(getStockLevel(null)).toBe(STOCK_LEVELS.OUT);
    expect(getStockLevel({ current_stock: "abc", reorder_level: 5 })).toBe(STOCK_LEVELS.OUT);
    expect(getStockLevel({ current_stock: 10, reorder_level: "abc" })).toBe(
      STOCK_LEVELS.HEALTHY
    );
  });
});

describe("filter products", function () {
  const sampleProducts = [
    { product_id: "p1", product_name: "San Miguel Pale Pilsen", barcode: "480001" },
    { product_id: "p2", product_name: "Red Horse 500ml", barcode: "480002" },
    { product_id: "p3", product_name: "Coke Sakto", barcode: null }
  ];

  it("filters products by partial case-insensitive name match", function () {
    const results = filterProducts(sampleProducts, "san");
    expect(results.length).toBe(1);
    expect(results[0].product_id).toBe("p1");
  });

  it("filters products by barcode match", function () {
    const results = filterProducts(sampleProducts, "480002");
    expect(results.length).toBe(1);
    expect(results[0].product_id).toBe("p2");
  });

  it("returns all products when search query is empty or whitespace", function () {
    const results = filterProducts(sampleProducts, "  ");
    expect(results.length).toBe(3);
  });

  it("handles invalid product lists, queries, and numeric barcodes", function () {
    expect(filterProducts(null, "rice")).toEqual([]);
    expect(filterProducts(sampleProducts, 123).length).toBe(3);
    expect(filterProducts([null, sampleProducts[0]], "").length).toBe(1);

    const numericBarcodeProducts = [{ product_id: "p1", product_name: "Rice", barcode: 480001 }];
    const results = filterProducts(numericBarcodeProducts, "480");
    expect(results.length).toBe(1);
    expect(results[0].product_id).toBe("p1");
  });
});

describe("PRODUCT_CATEGORIES", function () {
  it("exports 21 categories starting with 'All'", function () {
    expect(Array.isArray(PRODUCT_CATEGORIES)).toBe(true);
    expect(PRODUCT_CATEGORIES.length).toBe(21);
    expect(PRODUCT_CATEGORIES[0]).toBe("All");
    expect(PRODUCT_CATEGORIES[1]).toBe("Beverages");
    expect(PRODUCT_CATEGORIES[2]).toBe("Snacks");
    expect(PRODUCT_CATEGORIES[3]).toBe("Biscuits & Crackers");
    expect(PRODUCT_CATEGORIES[20]).toBe("Cigarettes & Tobacco");
  });
});

describe("validateImageUrl", function () {
  it("allows empty or undefined URLs since the field is optional", function () {
    expect(validateImageUrl("")).toBe("");
    expect(validateImageUrl("   ")).toBe("");
    expect(validateImageUrl(null)).toBe("");
    expect(validateImageUrl(undefined)).toBe("");
  });

  it("accepts valid http and https image URLs", function () {
    expect(validateImageUrl("https://example.com/product.jpg")).toBe("");
    expect(validateImageUrl("http://example.com/product.png")).toBe("");
    expect(
      validateImageUrl("https://images.unsplash.com/photo-1544943910-4c1dc44a0b27?w=400&auto=format")
    ).toBe("");
  });

  it("rejects non-http/https protocols such as javascript, ftp, and file", function () {
    expect(validateImageUrl("javascript:alert(1)")).toBe("URL must start with http:// or https://");
    expect(validateImageUrl("ftp://example.com/file.jpg")).toBe("URL must start with http:// or https://");
    expect(validateImageUrl("file:///C:/image.png")).toBe("URL must start with http:// or https://");
  });

  it("rejects malformed URLs without domains", function () {
    expect(validateImageUrl("https://")).toBe("Please enter a valid web URL");
    expect(validateImageUrl("not-a-valid-url")).toBe("URL must start with http:// or https://");
  });
});

describe("buildRestockListRows", function () {
  it("includes only active low-stock and out-of-stock products with suggested order quantities", function () {
    const rows = buildRestockListRows([
      {
        product_name: "Coke 330ml",
        barcode: "480001",
        base_unit: "Can",
        current_stock: 0,
        reorder_level: 10,
        cost_price: 22.5,
        is_active: true
      },
      {
        product_name: "Tuna Flakes",
        barcode: "480002",
        base_unit: "Can",
        current_stock: 4,
        reorder_level: 5,
        cost_price: 28,
        is_active: 1
      },
      {
        product_name: "Healthy Rice",
        barcode: "480003",
        base_unit: "Kilogram (kg)",
        current_stock: 25,
        reorder_level: 10,
        cost_price: 50,
        is_active: true
      },
      {
        product_name: "Inactive Item",
        barcode: "480004",
        base_unit: "Piece (pc)",
        current_stock: 0,
        reorder_level: 5,
        cost_price: 10,
        is_active: false
      }
    ]);

    expect(rows.length).toBe(2);
    expect(rows[0]).toEqual({
      product_name: "Coke 330ml",
      barcode: "480001",
      base_unit: "Can",
      current_stock: 0,
      reorder_level: 10,
      suggested_qty: 20,
      unit_cost: "22.50",
      estimated_total: "450.00"
    });
    expect(rows[1]).toEqual({
      product_name: "Tuna Flakes",
      barcode: "480002",
      base_unit: "Can",
      current_stock: 4,
      reorder_level: 5,
      suggested_qty: 6,
      unit_cost: "28.00",
      estimated_total: "168.00"
    });
  });

  it("handles empty, invalid, and zero-reorder inputs safely", function () {
    expect(buildRestockListRows(null)).toEqual([]);
    expect(buildRestockListRows([])).toEqual([]);

    const rows = buildRestockListRows([
      {
        product_name: "Loose Candy",
        current_stock: 0,
        reorder_level: 0,
        cost_price: -5
      }
    ]);
    expect(rows.length).toBe(1);
    expect(rows[0].suggested_qty).toBe(1);
    expect(rows[0].unit_cost).toBe("0.00");
    expect(rows[0].estimated_total).toBe("0.00");
  });
});

describe("product form helpers", function () {
  it("createEmptyProductForm returns blank defaults", function () {
    const form = createEmptyProductForm();
    expect(form.product_name).toBe("");
    expect(form.base_unit).toBe("Piece (pc)");
    expect(form.is_active).toBe(true);
  });

  it("validateProductFormField rejects missing and invalid values", function () {
    expect(validateProductFormField("product_name", "  ", {})).toContain("required");
    expect(validateProductFormField("product_name", "Rice", {})).toBe("");
    expect(validateProductFormField("selling_price", "0", {})).toContain("greater");
    expect(validateProductFormField("selling_price", "10", {})).toBe("");
    expect(validateProductFormField("cost_price", -1, {})).toContain("negative");
    expect(validateProductFormField("current_stock", -2, {})).toContain("negative");
    expect(validateProductFormField("reorder_level", "", {})).toBe("");
    expect(validateProductFormField("unknown_field", "x", {})).toBe("");
  });

  it("getStockBadgeTone maps stock level to badge tone", function () {
    expect(getStockBadgeTone({ current_stock: 0, reorder_level: 5 })).toBe("red");
    expect(getStockBadgeTone({ current_stock: 3, reorder_level: 5 })).toBe("amber");
    expect(getStockBadgeTone({ current_stock: 20, reorder_level: 5 })).toBe("dark");
  });
});
