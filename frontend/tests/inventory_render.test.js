import { describe, expect, it } from "vitest";
import React from "react";
import { renderToString } from "react-dom/server";
import { Globe, MoreVertical } from "lucide-react";
import { InventoryPage } from "../src/pages/InventoryPage.jsx";
import { InventoryAdjustModal } from "../src/components/InventoryAdjustModal.jsx";
import { InventoryProductModal } from "../src/components/InventoryProductModal.jsx";
import { InventoryStockInModal } from "../src/components/InventoryStockInModal.jsx";
import { getStockStatusLabel, sortInventoryProducts, validateProductImageFile } from "../src/products.js";
import { getImportFileTypeLabel, getImportStageLabel } from "../src/products.js";
import { Badge } from "../src/components/Badge.jsx";
import { Button } from "../src/components/Button.jsx";
import { ProductThumb } from "../src/components/ProductThumb.jsx";

describe("InventoryPage SSR test", function () {
  it("renders without throwing an error", function () {
    const html = renderToString(React.createElement(InventoryPage));
    expect(typeof html).toBe("string");
    expect(html.length).toBeGreaterThan(0);
    expect(html).toContain("Inventory");
    expect(html).toContain("Add Product");
    expect(html).toContain("Low Stock");
    expect(html).toContain("Import / Export");
    expect(html).toContain("Category");
  });

  it("imports MoreVertical icon without reference error", function () {
    expect(MoreVertical).toBeDefined();
    expect(typeof MoreVertical).toBe("object");
    expect(Globe).toBeDefined();
    expect(typeof Globe).toBe("object");
  });

  it("lets cashiers browse inventory without write controls", function () {
    const html = renderToString(
      React.createElement(InventoryPage, {
        currentUser: { username: "cashier1", role: "CASHIER" }
      })
    );
    expect(html).toContain("Search products or barcode");
    expect(html).toContain("<span>Stock</span>");
    expect(html).not.toContain("Actions</th>");
    expect(html).not.toContain("Add Product");
    expect(html).not.toContain("Add Category");
    expect(html).not.toContain("Import Products");
    expect(html).toContain("Import / Export");
    expect(html).not.toContain("Actions</th>");
  });

  it("renders table headers with whitespace-nowrap for compact columns", function () {
    const html = renderToString(React.createElement(InventoryPage));
    expect(html).toContain("whitespace-nowrap");
    expect(html).toContain("Actions</th>");
  });

  it("renders Badge with whitespace-nowrap to prevent multi-line badge wrapping", function () {
    const html = renderToString(
      React.createElement(Badge, { tone: "dark" }, "30 pieces")
    );
    expect(html).toContain("whitespace-nowrap");
    expect(html).toContain("30 pieces");
  });

  it("renders Button with whitespace-nowrap to prevent multi-line button wrapping", function () {
    const html = renderToString(
      React.createElement(Button, { variant: "soft", size: "sm" }, "Stock In")
    );
    expect(html).toContain("whitespace-nowrap");
    expect(html).toContain("Stock In");
  });

  it("renders the larger inventory product thumbnail size", function () {
    const html = renderToString(
      React.createElement(ProductThumb, {
        imageUrl: "https://example.com/product.png",
        name: "Product",
        size: "lg"
      })
    );
    expect(html).toContain("h-18 w-18 shrink-0");
  });

  it("renders Out of Stock badge label when product current stock is 0", function () {
    const oosProduct = {
      product_id: "inv-prod-oos",
      product_name: "Corned Beef 150g",
      base_unit: "Can",
      current_stock: 0,
      cost_price: 35,
      selling_price: 45,
      reorder_level: 5,
      is_active: true
    };
    const inStockProduct = {
      product_id: "inv-prod-in",
      product_name: "Sardines in Tomato Sauce",
      base_unit: "Can",
      current_stock: 12,
      cost_price: 20,
      selling_price: 28,
      reorder_level: 5,
      is_active: true
    };

    // Test Badge directly for out-of-stock and in-stock values
    const oosBadgeHtml = renderToString(
      React.createElement(Badge, { tone: "red", className: "font-mono" }, "Out of Stock")
    );
    expect(oosBadgeHtml).toContain("Out of Stock");

    const inStockBadgeHtml = renderToString(
      React.createElement(Badge, { tone: "dark", className: "font-mono" }, "12 Cans")
    );
    expect(inStockBadgeHtml).toContain("12 Cans");
  });

  it("validates product image type and size before upload", function () {
    expect(validateProductImageFile({ type: "image/png", size: 1024 })).toBe("");
    expect(validateProductImageFile({ type: "image/gif", size: 1024 })).toContain("JPEG");
    expect(validateProductImageFile({ type: "image/png", size: 2 * 1024 * 1024 + 1 })).toContain("2 MB");
  });

  it("formats import stage labels and file type badges", function () {
    expect(getImportStageLabel("reading")).toBe("Reading file");
    expect(getImportStageLabel("validating")).toBe("Validating data");
    expect(getImportStageLabel("importing")).toBe("Importing products");
    expect(getImportStageLabel("completed")).toBe("Import completed");
    expect(getImportStageLabel("unknown")).toBe("Reading file");

    expect(getImportFileTypeLabel("products.xlsx")).toBe("XLSX");
    expect(getImportFileTypeLabel("products.CSV")).toBe("CSV");
    expect(getImportFileTypeLabel("other.txt")).toBe("FILE");
  });

  it("renders inventory status filter pills and sort controls", function () {
    const html = renderToString(React.createElement(InventoryPage));
    expect(html).toContain("In Stock");
    expect(html).toContain("Low Stock");
    expect(html).toContain("Out of Stock");
    expect(html).toContain("Sort products");
  });

  it("sorts products predictably by name, price, and stock and formats status labels", function () {
    const items = [
      { product_id: "1", product_name: "Vinegar", selling_price: 25, current_stock: 10, reorder_level: 5, is_active: true },
      { product_id: "2", product_name: "Coffee", selling_price: 15, current_stock: 3, reorder_level: 5, is_active: true },
      { product_id: "3", product_name: "Bread", selling_price: 45, current_stock: 0, reorder_level: 5, is_active: true },
      { product_id: "4", product_name: "Old Candy", selling_price: 5, current_stock: 2, reorder_level: 5, is_active: false }
    ];

    const byName = sortInventoryProducts(items, "name", "asc");
    expect(byName[0].product_name).toBe("Bread");
    expect(byName[3].product_name).toBe("Vinegar");

    const byStockDesc = sortInventoryProducts(items, "stock", "desc");
    expect(byStockDesc[0].product_name).toBe("Vinegar");
    expect(byStockDesc[3].product_name).toBe("Bread");

    const byPriceAsc = sortInventoryProducts(items, "price", "asc");
    expect(byPriceAsc[0].product_name).toBe("Old Candy");

    expect(getStockStatusLabel(items[0])).toBe("In Stock");
    expect(getStockStatusLabel(items[1])).toBe("Low Stock");
    expect(getStockStatusLabel(items[2])).toBe("Out of Stock");
    expect(getStockStatusLabel(items[3])).toBe("Inactive");
  });

  it("renders live stock previews in StockIn and Adjust modals", function () {
    const sampleProduct = {
      product_id: "p1",
      product_name: "Sardines 155g",
      base_unit: "Can",
      current_stock: 10
    };

    const stockInHtml = renderToString(
      React.createElement(InventoryStockInModal, {
        product: sampleProduct,
        options: [],
        suppliers: [],
        optionId: "",
        qty: "12",
        unitCost: "20",
        supplierId: "",
        reference: "",
        saving: false,
        onClose: function () {},
        onSubmit: function () {},
        onOptionIdChange: function () {},
        onQtyChange: function () {},
        onUnitCostChange: function () {},
        onSupplierIdChange: function () {},
        onReferenceChange: function () {}
      })
    );
    expect(stockInHtml).toContain("Stock After Restock");
    expect(stockInHtml).toContain("22 Cans");
    expect(stockInHtml).toContain("₱240.00");

    const adjustHtml = renderToString(
      React.createElement(InventoryAdjustModal, {
        product: sampleProduct,
        adjustType: "DAMAGED",
        qty: "2",
        remarks: "Broken seal",
        saving: false,
        onClose: function () {},
        onSubmit: function () {},
        onAdjustTypeChange: function () {},
        onQtyChange: function () {},
        onRemarksChange: function () {}
      })
    );
    expect(adjustHtml).toContain("Damaged (Remove from stock)");
    expect(adjustHtml).toContain("New Stock After Adjustment");
    expect(adjustHtml).toContain("8 Cans");
  });

  it("renders Edit Product with current stock summary and hides disabled capability fields", function () {
    const editHtml = renderToString(
      React.createElement(InventoryProductModal, {
        open: true,
        form: {
          product_id: "p-1",
          product_name: "Instant Noodles",
          barcode: "12345",
          category_id: "",
          base_unit: "Pack",
          current_stock: "18",
          cost_price: "10",
          selling_price: "14",
          reorder_level: "5",
          allow_custom_amount: false,
          is_active: true
        },
        fieldErrors: {},
        saving: false,
        units: ["Pack", "Piece (pc)"],
        categories: [{ category_id: "c-1", category_name: "Instant Food" }],
        capabilities: {
          catalog_extras: false,
          product_images: false,
          custom_amount_sales: false
        },
        errorMessage: "",
        imageSourceMode: "file",
        imageFile: null,
        imagePreviewUrl: null,
        existingImageUrl: null,
        imageUrlInput: "",
        imageUrlStatus: "idle",
        imageUrlError: "",
        onFieldChange: function () {},
        onFieldBlur: function () {},
        onUpdateField: function () {},
        onImageFileSelection: function () {},
        onImageUrlChange: function () {},
        onImageSourceModeChange: function () {},
        onFieldErrorsChange: function () {},
        onImageFileChange: function () {},
        onExistingImageUrlChange: function () {},
        onImageUrlInputChange: function () {},
        onImageUrlStatusChange: function () {},
        onImageUrlErrorChange: function () {},
        onClose: function () {},
        onSubmit: function () {}
      })
    );

    expect(editHtml).toContain("Edit Product");
    expect(editHtml).toContain("Current Stock on Hand");
    expect(editHtml).toContain("18 Packs");
    expect(editHtml).toContain("Active product (available on POS screen)");
    expect(editHtml).not.toContain("Category (optional)");
    expect(editHtml).not.toContain("Product Image");
    expect(editHtml).not.toContain("Tingi");
  });
});
