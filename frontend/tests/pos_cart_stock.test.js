// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { api } from "../src/api.js";
import {
  canAddStockToCart,
  calculateProductCartStockUsage,
  computeItemBaseQuantity
} from "../src/cart.js";
import { ErrorBanner } from "../src/components/ErrorBanner.jsx";
import { PosPage } from "../src/pages/PosPage.jsx";

describe("POS cart stock quantity validation", function () {
  const dummyProduct = {
    product_id: "prod-100",
    product_name: "Century Tuna 180g",
    base_unit: "Can",
    current_stock: 3,
    selling_price: 45
  };

  it("allows additions until current stock is reached", function () {
    let cart = [];

    // Add 1st can
    let check = canAddStockToCart({
      cartItems: cart,
      product: dummyProduct,
      additionalBaseQuantity: 1
    });
    expect(check.allowed).toBe(true);
    cart = [
      {
        product_id: dummyProduct.product_id,
        quantity: 1,
        base_quantity_per_unit: 1
      }
    ];

    // Add 2nd can
    check = canAddStockToCart({
      cartItems: cart,
      product: dummyProduct,
      additionalBaseQuantity: 1
    });
    expect(check.allowed).toBe(true);
    cart = [
      {
        product_id: dummyProduct.product_id,
        quantity: 2,
        base_quantity_per_unit: 1
      }
    ];

    // Add 3rd can (reaches stock limit of 3)
    check = canAddStockToCart({
      cartItems: cart,
      product: dummyProduct,
      additionalBaseQuantity: 1
    });
    expect(check.allowed).toBe(true);
    cart = [
      {
        product_id: dummyProduct.product_id,
        quantity: 3,
        base_quantity_per_unit: 1
      }
    ];

    // Try to add 4th can (should be blocked)
    check = canAddStockToCart({
      cartItems: cart,
      product: dummyProduct,
      additionalBaseQuantity: 1
    });
    expect(check.allowed).toBe(false);
    expect(check.message).toBe(
      "Requested quantity exceeds available stock for Century Tuna 180g (3 Cans available)."
    );
  });

  it("blocks incrementing cart quantity when at max stock", function () {
    const cart = [
      {
        key: "prod-100:base",
        product_id: dummyProduct.product_id,
        quantity: 3,
        base_quantity_per_unit: 1
      }
    ];

    // Attempting to increment by 1
    const check = canAddStockToCart({
      cartItems: cart,
      product: dummyProduct,
      additionalBaseQuantity: 1
    });
    expect(check.allowed).toBe(false);
    expect(check.message).toBe(
      "Requested quantity exceeds available stock for Century Tuna 180g (3 Cans available)."
    );
  });

  it("validates combined stock usage across base units and selling options", function () {
    const noodlesProduct = {
      product_id: "prod-200",
      product_name: "Lucky Me Pancit Canton",
      base_unit: "Piece (pc)",
      current_stock: 10,
      selling_price: 15
    };
    const packOf6 = {
      option_id: "opt-pack-6",
      option_name: "Pack of 6",
      quantity: 6,
      price: 85
    };

    // Add 1 Pack of 6 (consumes 6 pcs)
    const packMultiplier = computeItemBaseQuantity({
      product: noodlesProduct,
      option: packOf6,
      quantity: 1
    });
    expect(packMultiplier).toBe(6);

    let cart = [
      {
        product_id: noodlesProduct.product_id,
        quantity: 1,
        base_quantity_per_unit: packMultiplier
      }
    ];

    // Adding 4 single pcs should succeed (6 + 4 = 10 pcs)
    let check = canAddStockToCart({
      cartItems: cart,
      product: noodlesProduct,
      additionalBaseQuantity: 4
    });
    expect(check.allowed).toBe(true);

    // Adding another Pack of 6 should be rejected (6 + 6 = 12 > 10)
    check = canAddStockToCart({
      cartItems: cart,
      product: noodlesProduct,
      additionalBaseQuantity: packMultiplier
    });
    expect(check.allowed).toBe(false);
    expect(check.message).toBe(
      "Requested quantity exceeds available stock for Lucky Me Pancit Canton (10 Pieces (pcs) available)."
    );
  });

  it("validates custom tingi amount against available fractional stock", function () {
    const oilProduct = {
      product_id: "prod-300",
      product_name: "Cooking Oil",
      base_unit: "Liter (L)",
      current_stock: 0.5,
      selling_price: 100,
      allow_custom_amount: true
    };

    // ₱60 worth at ₱100/L requires 0.6 L -> exceeds 0.5 L
    const excessBaseQty = computeItemBaseQuantity({
      product: oilProduct,
      customAmount: 60
    });
    expect(excessBaseQty).toBe(0.6);

    let check = canAddStockToCart({
      cartItems: [],
      product: oilProduct,
      additionalBaseQuantity: excessBaseQty
    });
    expect(check.allowed).toBe(false);
    expect(check.message).toBe(
      "Requested quantity exceeds available stock for Cooking Oil (0.5 Liters (L) available)."
    );

    // ₱40 worth at ₱100/L requires 0.4 L -> fits within 0.5 L
    const validBaseQty = computeItemBaseQuantity({
      product: oilProduct,
      customAmount: 40
    });
    expect(validBaseQty).toBe(0.4);

    check = canAddStockToCart({
      cartItems: [],
      product: oilProduct,
      additionalBaseQuantity: validBaseQty
    });
    expect(check.allowed).toBe(true);
  });

  it("renders ErrorBanner correctly with stock exceeded message", function () {
    const errorMsg =
      "Requested quantity exceeds available stock for Coke Can (5 Pieces (pcs) available).";
    const html = renderToString(React.createElement(ErrorBanner, { message: errorMsg }));
    expect(html).toContain("Requested quantity exceeds available stock for Coke Can (5 Pieces (pcs) available).");
    expect(html).toContain("text-rose-700");
  });

  it("validates direct custom quantity changes against available stock", function () {
    const product = {
      product_id: "prod-direct",
      product_name: "Instant Noodles",
      base_unit: "Pack",
      current_stock: 5,
      selling_price: 15
    };

    // Item already has quantity 2 in cart
    const cart = [
      {
        product_id: product.product_id,
        quantity: 2,
        base_quantity_per_unit: 1
      }
    ];

    // Changing directly to 5 requires delta of 3 (2 + 3 = 5 <= 5 stock) -> allowed
    let check = canAddStockToCart({
      cartItems: cart,
      product: product,
      additionalBaseQuantity: 3
    });
    expect(check.allowed).toBe(true);

    // Changing directly to 6 requires delta of 4 (2 + 4 = 6 > 5 stock) -> rejected
    check = canAddStockToCart({
      cartItems: cart,
      product: product,
      additionalBaseQuantity: 4
    });
    expect(check.allowed).toBe(false);
    expect(check.message).toContain("Requested quantity exceeds available stock");
  });

  it("blocks out-of-stock product additions and automatically allows them once replenished", function () {
    const product = {
      product_id: "prod-replenish",
      product_name: "Evaporated Milk",
      base_unit: "Can",
      current_stock: 0,
      selling_price: 32
    };

    // When stock is 0, addition is blocked
    const initialCheck = canAddStockToCart({
      cartItems: [],
      product: product,
      additionalBaseQuantity: 1
    });
    expect(initialCheck.allowed).toBe(false);
    expect(initialCheck.message).toBe("Evaporated Milk is out of stock");

    // Stock is replenished
    const replenishedProduct = Object.assign({}, product, { current_stock: 24 });
    const replenishedCheck = canAddStockToCart({
      cartItems: [],
      product: replenishedProduct,
      additionalBaseQuantity: 1
    });
    expect(replenishedCheck.allowed).toBe(true);
  });

  it("shows available stock on product card after cart usage", async function () {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    const productItem = {
      product_id: "prod-display",
      product_name: "Display Rice",
      base_unit: "Piece (pc)",
      current_stock: 10,
      reorder_level: 1,
      selling_price: 20,
      is_active: true
    };
    const cartItem = {
      key: "prod-display:base",
      product_id: "prod-display",
      product_name: "Display Rice",
      quantity: 2,
      unit_price: 20,
      base_quantity_per_unit: 1
    };

    vi.spyOn(api, "listProducts").mockResolvedValue([productItem]);
    vi.spyOn(api, "listLowStockProducts").mockResolvedValue([]);
    vi.spyOn(api, "listCategories").mockResolvedValue([]);
    vi.spyOn(api, "listCustomers").mockResolvedValue([]);

    async function renderCard(cartValue) {
      const cardContainer = document.createElement("div");
      document.body.appendChild(cardContainer);
      const cardRoot = createRoot(cardContainer);
      await act(async function () {
        cardRoot.render(
          React.createElement(PosPage, {
            cartItems: cartValue,
            orderDiscount: 0
          })
        );
      });
      const cardText = cardContainer.textContent;
      await act(async function () {
        cardRoot.unmount();
      });
      cardContainer.remove();
      return cardText;
    }

    expect(await renderCard([cartItem])).toContain("Stock: 8");
    expect(await renderCard([])).toContain("Stock: 10");
    vi.restoreAllMocks();
  });
});
