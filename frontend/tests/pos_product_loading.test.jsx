// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import * as api from "../src/api.js";

vi.mock("../src/api.js", { spy: true });
import { PosPage } from "../src/pages/PosPage.jsx";

describe("POS product catalog loading", function () {
  let container = null;
  let root = null;

  beforeEach(function () {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    vi.useFakeTimers();
  });

  afterEach(async function () {
    if (root) {
      await act(async function () {
        root.unmount();
      });
    }
    if (container) {
      container.remove();
      container = null;
    }
    vi.useRealTimers();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  function makeProduct(index) {
    return {
      product_id: "prod-page-" + String(index),
      product_name: "Page Product " + String(index),
      base_unit: "piece",
      current_stock: 12,
      selling_price: 25,
      is_active: true
    };
  }

  function makeFullPage() {
    const page = [];
    for (let index = 0; index < 200; index = index + 1) {
      page.push(makeProduct(index));
    }
    return page;
  }

  function renderPosPage() {
    const props = {
      capabilities: {
        customer_credit: false,
        catalog_extras: false,
        selling_options: false,
        custom_amount_sales: false
      }
    };
    root.render(React.createElement(PosPage, props));
  }

  it("shows matching skeleton cards for a slow initial request, then replaces them with products", async function () {
    let resolveProducts;
    const productsRequest = new Promise(function (resolve) {
      resolveProducts = resolve;
    });
    api.listAllProducts.mockReturnValueOnce(productsRequest);
    api.listLowStockProducts.mockResolvedValue([]);

    await act(async function () {
      renderPosPage();
    });
    expect(container.textContent).not.toContain("No products found");

    await act(async function () {
      vi.advanceTimersByTime(150);
    });
    expect(container.querySelector('[aria-label="Loading products"]')).not.toBeNull();
    expect(container.querySelector(".pos-product-grid").children.length).toBe(6);

    await act(async function () {
      resolveProducts([
        {
          product_id: "prod-load-1",
          product_name: "Canned Sardines",
          base_unit: "Can",
          current_stock: 12,
          selling_price: 25,
          is_active: true
        }
      ]);
      await productsRequest;
    });
    expect(container.querySelector('[aria-label="Loading products"]')).toBeNull();
    expect(container.querySelector(".pos-product-grid").textContent).toContain("Canned Sardines");
  });

  it("does not flash skeleton cards for a fast response", async function () {
    api.listAllProducts.mockResolvedValueOnce([]);
    api.listLowStockProducts.mockResolvedValue([]);

    await act(async function () {
      renderPosPage();
    });
    await act(async function () {
      vi.advanceTimersByTime(200);
    });

    expect(container.querySelector('[aria-label="Loading products"]')).toBeNull();
    expect(container.textContent).toContain("No products found");
  });

  it("shows a catalog error instead of the empty state when the initial request fails", async function () {
    api.listAllProducts.mockRejectedValueOnce(new Error("Catalog unavailable"));
    api.listLowStockProducts.mockResolvedValue([]);

    await act(async function () {
      renderPosPage();
    });

    expect(container.textContent).toContain("Could not load products.");
    expect(container.textContent).toContain("Catalog unavailable");
    expect(container.textContent).not.toContain("No products found");
    expect(container.querySelector('[aria-label="Loading products"]')).toBeNull();
  });

  it("fetches every product page before showing the catalog", async function () {
    const fetchMock = vi.fn(function (url) {
      const data = url.includes("offset=0") ? makeFullPage() : [makeProduct(200)];
      return Promise.resolve({
        ok: true,
        json: function () { return Promise.resolve({ data: data }); }
      });
    });
    vi.stubGlobal("fetch", fetchMock);
    api.listLowStockProducts.mockResolvedValue([]);

    await act(async function () {
      renderPosPage();
    });

    const productCalls = fetchMock.mock.calls.filter(function (c) {
      return String(c[0]).startsWith("/api/products?");
    });
    expect(productCalls).toHaveLength(2);
    expect(productCalls[0][0]).toBe("/api/products?limit=200&offset=0");
    expect(productCalls[1][0]).toBe("/api/products?limit=200&offset=200");
    const gridText = container.querySelector(".pos-product-grid").textContent;
    expect(gridText).toContain("Page Product 0");
    expect(gridText).toContain("Page Product 199");
    expect(gridText).toContain("Page Product 200");
  }, 15000);

  it("shows a catalog error when a later product page fails", async function () {
    const fetchMock = vi.fn(function (url) {
      if (url.includes("offset=0")) {
        return Promise.resolve({
          ok: true,
          json: function () { return Promise.resolve({ data: makeFullPage() }); }
        });
      }
      return Promise.resolve({
        ok: false,
        status: 500,
        json: function () { return Promise.resolve({ error: { message: "Page unavailable" } }); }
      });
    });
    vi.stubGlobal("fetch", fetchMock);
    api.listLowStockProducts.mockResolvedValue([]);

    await act(async function () {
      renderPosPage();
    });

    expect(container.textContent).toContain("Could not load products.");
    expect(container.textContent).toContain("Page unavailable");
    expect(container.textContent).not.toContain("Page Product 0");
  }, 15000);
});
