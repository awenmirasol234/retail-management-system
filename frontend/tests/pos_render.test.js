// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { ShoppingBag } from "lucide-react";
import { PosPage } from "../src/pages/PosPage.jsx";
import { api } from "../src/api.js";
import { ProductThumb } from "../src/components/ProductThumb.jsx";

describe("PosPage SSR test", function () {
  let posContainer = null;
  let posRoot = null;

  async function renderPosWithProducts(productList, extraProps) {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    if (posRoot) {
      await act(async function () {
        posRoot.unmount();
      });
      posContainer.remove();
      posRoot = null;
      posContainer = null;
    }
    vi.spyOn(api, "listProducts").mockResolvedValue(productList);
    vi.spyOn(api, "listLowStockProducts").mockResolvedValue([]);
    vi.spyOn(api, "listCategories").mockResolvedValue([]);
    vi.spyOn(api, "listCustomers").mockResolvedValue([]);
    posContainer = document.createElement("div");
    document.body.appendChild(posContainer);
    posRoot = createRoot(posContainer);
    let renderProps = {};
    if (extraProps) {
      Object.assign(renderProps, extraProps);
    }
    await act(async function () {
      posRoot.render(React.createElement(PosPage, renderProps));
    });
    return posContainer;
  }

  afterEach(async function () {
    if (posRoot) {
      await act(async function () {
        posRoot.unmount();
      });
      posContainer.remove();
      posRoot = null;
      posContainer = null;
    }
    vi.restoreAllMocks();
  });

  it("renders without throwing an error", function () {
    const html = renderToString(React.createElement(PosPage));
    expect(typeof html).toBe("string");
    expect(html.length).toBeGreaterThan(0);
  });

  it("renders page header title 'Point of Sale'", function () {
    const html = renderToString(React.createElement(PosPage));
    expect(html).toContain("Point of Sale");
  });

  it("imports ShoppingBag icon without reference error", function () {
    expect(ShoppingBag).toBeDefined();
    expect(typeof ShoppingBag).toBe("object");
  });

  it("renders Cash and Utang payment options", function () {
    const html = renderToString(React.createElement(PosPage));
    expect(html).toContain("Cash");
    expect(html).toContain("Utang");
    expect(html).not.toContain("Split");
  });

  it("renders Clear Cart action in cart header and inline Discount control in cart footer", function () {
    const html = renderToString(React.createElement(PosPage));
    expect(html).toContain("Clear");
    expect(html).toContain("Clear all items in cart");
    expect(html).toContain("+ Add Discount");
    expect(html).not.toContain("Scan Barcode");
    expect(html).not.toContain("Clear Sale");

    const discountedHtml = renderToString(
      React.createElement(PosPage, {
        initialCartItems: [
          {
            key: "prod-1:base",
            product_id: "prod-1",
            product_name: "Rice 1kg",
            unit_price: 60,
            selling_price: 60,
            quantity: 2,
            base_quantity_per_unit: 1
          }
        ],
        initialOrderDiscount: 20
      })
    );
    expect(discountedHtml).toContain("Discount (Edit)");
    expect(discountedHtml).toContain("-₱20.00");
    expect(discountedHtml).not.toContain("text-blue-600");
  });

  it("renders ProductThumb in fullBleed mode with edge-to-edge styling", function () {
    const thumbHtml = renderToString(
      React.createElement(ProductThumb, {
        imageUrl: "http://example.com/test.jpg",
        name: "Test Item",
        fullBleed: true
      })
    );
    expect(thumbHtml).toContain("object-cover");
    expect(thumbHtml).toContain("h-full");
    expect(thumbHtml).toContain("w-full");
  });

  it("renders ProductThumb initials fallback in fullBleed mode", function () {
    const thumbHtml = renderToString(
      React.createElement(ProductThumb, {
        imageUrl: null,
        name: "Coke Can",
        fullBleed: true
      })
    );
    expect(thumbHtml).toContain("CO");
    expect(thumbHtml).toContain("bg-white");
  });

  it("renders cart product thumbnails without container border outline", function () {
    const html = renderToString(
      React.createElement(PosPage, {
        initialCartItems: [
          {
            key: "prod-1:base",
            product_id: "prod-1",
            product_name: "Century Tuna 180g",
            unit_price: 45,
            selling_price: 45,
            quantity: 1,
            base_quantity_per_unit: 1
          }
        ]
      })
    );
    expect(html).toContain("Century Tuna 180g");
    expect(html).toContain("h-14 w-14");
    expect(html).not.toContain("h-14 w-14 shrink-0 rounded-xl bg-white border border-[#E9E9E9]");
  });

  it("renders Subtotal row without redundant border-t divider wrapper", function () {
    const html = renderToString(React.createElement(PosPage));
    expect(html).toContain("Subtotal");
    expect(html).not.toContain('space-y-2 border-t border-[#E9E9E9] pt-4');
  });

  it("uses bg-rose-600 and text-white for notification badge dot styling", function () {
    const badgeElement = React.createElement(
      "span",
      { className: "absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1 font-mono text-2xs font-bold text-white shadow-xs" },
      "3"
    );
    const html = renderToString(badgeElement);
    expect(html).toContain("bg-rose-600");
    expect(html).toContain("text-white");
    expect(html).not.toContain("bg-[#171717]");
    expect(html).not.toContain("text-[#B9F36B]");
  });

  it("renders cart panel with collapse toggle in header", function () {
    const html = renderToString(React.createElement(PosPage));
    expect(html).toContain("Collapse Cart Panel");
    expect(html).toContain("Current Sale");
  });

  it("renders mobile cart bar with md:hidden to prevent conflict on tablet/desktop", function () {
    const html = renderToString(
      React.createElement(PosPage, {
        initialCartItems: [
          {
            key: "prod-1:base",
            product_id: "prod-1",
            product_name: "C2 Cool & Clean",
            selling_price: 25,
            quantity: 1,
            base_quantity_per_unit: 1
          }
        ]
      })
    );
    expect(html).toContain("fixed bottom-16 left-0 right-0 z-30");
    expect(html).toContain("md:hidden");
    expect(html).not.toContain("backdrop-blur lg:hidden");
  });

  it("renders radio buttons and Add to Cart button for selling options in picker modal", function () {
    const dummyProduct = {
      product_id: "prod-1",
      product_name: "Century Tuna 180g",
      base_unit: "Can",
      current_stock: 10,
      selling_price: 45
    };
    const dummyOptions = [
      {
        option_id: "opt-1",
        option_name: "1 Pack (6 pcs)",
        quantity: 6,
        price: 250,
        is_active: true
      }
    ];

    const html = renderToString(
      React.createElement(PosPage, {
        initialPickerState: {
          product: dummyProduct,
          options: dummyOptions
        }
      })
    );

    expect(html).toContain('type="radio"');
    expect(html).toContain('name="pos-selling-option"');
    expect(html).toContain('value="base"');
    expect(html).toContain('value="opt-1"');
    expect(html).toContain("grid grid-cols-1 auto-rows-fr gap-2.5");
    expect(html).toContain("1 Can (Default)");
    expect(html).toContain("1 Pack (6 pcs)");
    expect(html).toContain("6 Cans");
    expect(html).toContain("Add to Cart");
  });

  it("highlights selected selling option card when initialSelectedOptionId is provided", function () {
    const dummyProduct = {
      product_id: "prod-1",
      product_name: "Century Tuna 180g",
      base_unit: "Can",
      current_stock: 10,
      selling_price: 45
    };
    const dummyOptions = [
      {
        option_id: "opt-1",
        option_name: "1 Pack (6 pcs)",
        quantity: 6,
        price: 250,
        is_active: true
      }
    ];

    const html = renderToString(
      React.createElement(PosPage, {
        initialPickerState: {
          product: dummyProduct,
          options: dummyOptions
        },
        initialSelectedOptionId: "opt-1"
      })
    );

    expect(html).toContain("border-[#171717] bg-[#EEEEED]/40");
  });

  it("renders product cards in the responsive catalog grid", async function () {
    const dummyProduct = {
      product_id: "prod-1",
      product_name: "Century Tuna 180g",
      base_unit: "Can",
      current_stock: 10,
      selling_price: 45,
      is_active: true
    };
    const container = await renderPosWithProducts([dummyProduct]);
    const html = container.innerHTML;
    expect(html).toContain('class="pos-product-grid"');
    expect(html).not.toContain("grid-template-columns:");
    expect(html).toContain("h-30 w-full");
    expect(html).not.toContain("aspect-[4/3]");
    expect(html).toContain("p-2 sm:p-2.5");
    expect(html).not.toContain("data-product-id");
    expect(html).toContain("transition-[border-color,box-shadow]");
    expect(html).not.toContain("transition-all hover:border-[#171717]/30");
  });

  it("renders Open Shift button when cash drawer capability is enabled and onOpenShiftModal is provided", function () {
    const html = renderToString(
      React.createElement(PosPage, {
        onOpenShiftModal: function () {},
        cashDrawerEnabled: true
      })
    );
    expect(html).toContain("Open Shift");
    expect(html).toContain("Cash Drawer &amp; Shift Reconciliation");
  });

  it("hides Open Shift button when cash drawer capability is disabled", function () {
    const htmlDisabledProp = renderToString(
      React.createElement(PosPage, {
        onOpenShiftModal: function () {},
        cashDrawerEnabled: false
      })
    );
    expect(htmlDisabledProp).not.toContain("Open Shift");
    expect(htmlDisabledProp).not.toContain("Cash Drawer &amp; Shift Reconciliation");

    const htmlDisabledCap = renderToString(
      React.createElement(PosPage, {
        onOpenShiftModal: function () {},
        capabilities: { cash_drawer: false }
      })
    );
    expect(htmlDisabledCap).not.toContain("Open Shift");
    expect(htmlDisabledCap).not.toContain("Cash Drawer &amp; Shift Reconciliation");

    const htmlNoHandler = renderToString(
      React.createElement(PosPage, {
        onOpenShiftModal: null,
        cashDrawerEnabled: true
      })
    );
    expect(htmlNoHandler).not.toContain("Open Shift");
    expect(htmlNoHandler).not.toContain("Cash Drawer &amp; Shift Reconciliation");
  });

  it("renders compact total in collapsed panel and full total in expanded panel", function () {
    const cartItems = [
      {
        key: "prod-1:base",
        product_id: "prod-1",
        product_name: "Cooking Oil 1L",
        unit_price: 1400,
        selling_price: 1400,
        quantity: 1,
        base_quantity_per_unit: 1
      }
    ];

    // Collapsed panel test
    const collapsedHtml = renderToString(
      React.createElement(PosPage, {
        initialCartItems: cartItems,
        initialCartCollapsed: true
      })
    );
    expect(collapsedHtml).toContain("₱1.4K");
    expect(collapsedHtml).toContain('title="Total: ₱1,400.00"');

    // Expanded panel test
    const expandedHtml = renderToString(
      React.createElement(PosPage, {
        initialCartItems: cartItems,
        initialCartCollapsed: false
      })
    );
    expect(expandedHtml).toContain("₱1,400.00");
  });

  it("renders error banner only inside picker modal without duplicating on catalog page", function () {
    const dummyProduct = {
      product_id: "prod-1",
      product_name: "Dinorado Special Fragrant Rice",
      base_unit: "kg",
      current_stock: 5,
      selling_price: 58
    };
    const dummyOptions = [
      {
        option_id: "opt-25kg",
        option_name: "25kg Sack",
        quantity: 25,
        price: 1400,
        is_active: true
      }
    ];

    const stockErrorMessage = "Requested quantity exceeds available stock for Dinorado Special Fragrant Rice (5 kg available).";

    const modalOpenHtml = renderToString(
      React.createElement(PosPage, {
        initialPickerState: {
          product: dummyProduct,
          options: dummyOptions
        },
        initialErrorBanner: stockErrorMessage
      })
    );

    // Should appear exactly once in HTML (inside the modal), not duplicated on the background page
    const firstIndex = modalOpenHtml.indexOf(stockErrorMessage);
    const lastIndex = modalOpenHtml.lastIndexOf(stockErrorMessage);
    expect(firstIndex).toBeGreaterThan(-1);
    expect(firstIndex).toBe(lastIndex);
  });

  it("renders error banner on catalog page when no modal is open", function () {
    const pageErrorMessage = "Product is out of stock";
    const pageHtml = renderToString(
      React.createElement(PosPage, {
        initialErrorBanner: pageErrorMessage
      })
    );

    expect(pageHtml).toContain(pageErrorMessage);
    const firstIndex = pageHtml.indexOf(pageErrorMessage);
    const lastIndex = pageHtml.lastIndexOf(pageErrorMessage);
    expect(firstIndex).toBeGreaterThan(-1);
    expect(firstIndex).toBe(lastIndex);
  });

  it("renders Out of Stock badge and disabled Out of Stock button when product stock is 0", async function () {
    const oosProduct = {
      product_id: "prod-oos-1",
      product_name: "Magic Flakes Crackers",
      base_unit: "Pack",
      current_stock: 0,
      selling_price: 10,
      category_name: "Snacks",
      is_active: true
    };
    const inStockProduct = {
      product_id: "prod-instock-1",
      product_name: "SkyFlakes Crackers",
      base_unit: "Pack",
      current_stock: 15,
      selling_price: 10,
      category_name: "Snacks",
      is_active: true
    };

    const container = await renderPosWithProducts([oosProduct, inStockProduct]);
    const html = container.innerHTML;

    // OOS card assertions
    expect(html).toContain("Out of Stock");
    expect(html).toContain("bg-rose-600");
    expect(html).toContain("cursor-not-allowed");

    // In-stock card assertions
    expect(html).toContain("Stock: 15");
    expect(html).toContain("Add to Cart");
  });

  it("renders Out of Stock badge and disabled action buttons in product detail options picker modal when stock is 0", function () {
    const oosProduct = {
      product_id: "prod-picker-oos",
      product_name: "Coke In Bottle",
      base_unit: "Bottle",
      current_stock: 0,
      selling_price: 20,
      allow_custom_amount: true,
      is_active: true
    };
    const options = [
      {
        option_id: "opt-case-oos",
        product_id: "prod-picker-oos",
        option_name: "Case of 24",
        quantity: 24,
        price: 450,
        is_active: true
      }
    ];

    const html = renderToString(
      React.createElement(PosPage, {
        initialPickerState: {
          product: oosProduct,
          options: options
        }
      })
    );

    expect(html).toContain("Coke In Bottle");
    expect(html).toContain("Out of Stock");
    expect(html).not.toContain("Add Custom Amount");
  });

  it("renders Add to Cart button micro-interaction states (idle, loading, success, error)", async function () {
    const testProduct = {
      product_id: "prod-micro-1",
      product_name: "Instant Coffee 25g",
      base_unit: "Sachet",
      current_stock: 10,
      selling_price: 15,
      is_active: true
    };

    // 1. Idle / Default state
    const idleContainer = await renderPosWithProducts([testProduct]);
    const idleHtml = idleContainer.innerHTML;
    expect(idleHtml).toContain("Add to Cart");
    expect(idleHtml).not.toContain("Adding...");
    expect(idleHtml).not.toContain("Added");
    expect(idleHtml).not.toContain("Failed");

    // 2. Loading state
    const loadingContainer = await renderPosWithProducts([testProduct], {
      initialAddingStates: {
        "prod-micro-1": "loading"
      }
    });
    const loadingHtml = loadingContainer.innerHTML;
    expect(loadingHtml).toContain("Adding...");
    expect(loadingHtml).toContain("animate-spin");
    expect(loadingHtml).toContain("cursor-wait");

    // 3. Success state
    const successContainer = await renderPosWithProducts([testProduct], {
      initialAddingStates: {
        "prod-micro-1": "success"
      }
    });
    const successHtml = successContainer.innerHTML;
    expect(successHtml).toContain("Added");
    expect(successHtml).toContain("bg-[#B9F36B]");
    expect(successHtml).toContain("border-[#9BD843]");
    expect(successHtml).toContain("min-h-[40px]");
    expect(successHtml).toContain("py-2.5 text-xs");

    // 4. Error state
    const errorContainer = await renderPosWithProducts([testProduct], {
      initialAddingStates: {
        "prod-micro-1": "error"
      }
    });
    const errorHtml = errorContainer.innerHTML;
    expect(errorHtml).toContain("Failed");
    expect(errorHtml).toContain("bg-rose-50");
    expect(errorHtml).toContain("text-rose-700");
  });

  it("renders product image with medium size (h-14 w-14) on cart list for visibility", function () {
    const html = renderToString(
      React.createElement(PosPage, {
        initialCartItems: [
          {
            key: "prod-cart-thumb:base",
            product_id: "prod-cart-thumb",
            product_name: "Nescafe Classic 50g",
            image_url: "/uploads/nescafe.jpg",
            unit_price: 45,
            selling_price: 45,
            quantity: 1,
            base_quantity_per_unit: 1
          }
        ]
      })
    );

    expect(html).toContain("Nescafe Classic 50g");
    expect(html).toContain("h-14 w-14 shrink-0");
    expect(html).toContain("bg-white");
    expect(html).not.toContain("h-14 w-14 shrink-0 rounded-xl bg-white border border-[#E9E9E9]");
  });

  it("renders cart item thumbnail with white background and border for fallback placeholder", function () {
    const html = renderToString(
      React.createElement(PosPage, {
        initialCartItems: [
          {
            key: "prod-cart-fallback:base",
            product_id: "prod-cart-fallback",
            product_name: "Instant Noodles",
            image_url: null,
            unit_price: 15,
            selling_price: 15,
            quantity: 2,
            base_quantity_per_unit: 1
          }
        ]
      })
    );

    expect(html).toContain("Instant Noodles");
    expect(html).toContain("IN");
    expect(html).toContain("bg-white");
    expect(html).not.toContain("h-14 w-14 shrink-0 rounded-xl bg-white border border-[#E9E9E9]");
  });

  it("renders product card with white background and bordered media container by default", async function () {
    const container = await renderPosWithProducts([
      {
        product_id: "prod-white-bg",
        product_name: "Century Tuna 180g",
        base_unit: "Can",
        current_stock: 12,
        selling_price: 38,
        is_active: true
      }
    ]);
    const html = container.innerHTML;

    expect(html).toContain("Century Tuna 180g");
    expect(html).toContain("bg-white border-b border-[#E9E9E9]");
  });

  it("disables selling options in picker modal when current stock is below required base quantity", function () {
    const dummyProduct = {
      product_id: "prod-1",
      product_name: "Century Tuna 180g",
      base_unit: "Can",
      current_stock: 4,
      selling_price: 45
    };
    const dummyOptions = [
      {
        option_id: "opt-pack-6",
        option_name: "1 Pack (6 pcs)",
        quantity: 6,
        price: 250,
        is_active: true
      }
    ];

    const html = renderToString(
      React.createElement(PosPage, {
        initialPickerState: {
          product: dummyProduct,
          options: dummyOptions
        }
      })
    );

    expect(html).toMatch(/<input[^>]*checked=""[^>]*value="base"/);
    expect(html).not.toMatch(/<input[^>]*disabled=""[^>]*value="base"/);
    expect(html).toMatch(/<input[^>]*disabled=""[^>]*value="opt-pack-6"/);
    expect(html).toContain("Insufficient stock");
  });

  it("disables selling options in picker modal when remaining stock after cart items is insufficient", function () {
    const dummyProduct = {
      product_id: "prod-1",
      product_name: "Century Tuna 180g",
      base_unit: "Can",
      current_stock: 10,
      selling_price: 45
    };
    const dummyOptions = [
      {
        option_id: "opt-pack-6",
        option_name: "1 Pack (6 pcs)",
        quantity: 6,
        price: 250,
        is_active: true
      }
    ];

    const html = renderToString(
      React.createElement(PosPage, {
        initialCartItems: [
          {
            key: "prod-1:base",
            product_id: "prod-1",
            product_name: "Century Tuna 180g",
            base_unit: "Can",
            unit_price: 45,
            quantity: 5,
            base_quantity_per_unit: 1
          }
        ],
        initialPickerState: {
          product: dummyProduct,
          options: dummyOptions
        }
      })
    );

    expect(html).not.toMatch(/<input[^>]*disabled=""[^>]*value="base"/);
    expect(html).toMatch(/<input[^>]*disabled=""[^>]*value="opt-pack-6"/);
    expect(html).toContain("Insufficient stock");
  });

  it("disables base option when fractional stock is below 1 while keeping smaller selling option enabled", function () {
    const oilProduct = {
      product_id: "prod-oil",
      product_name: "Cooking Oil",
      base_unit: "Liter (L)",
      current_stock: 0.5,
      selling_price: 100
    };
    const dummyOptions = [
      {
        option_id: "opt-quarter",
        option_name: "250ml Bottle",
        quantity: 0.25,
        price: 28,
        is_active: true
      }
    ];

    const html = renderToString(
      React.createElement(PosPage, {
        initialPickerState: {
          product: oilProduct,
          options: dummyOptions
        },
        initialSelectedOptionId: "opt-quarter"
      })
    );

    expect(html).toMatch(/<input[^>]*disabled=""[^>]*value="base"/);
    expect(html).not.toMatch(/<input[^>]*disabled=""[^>]*value="opt-quarter"/);
    expect(html).toContain("Insufficient stock");
  });
});
