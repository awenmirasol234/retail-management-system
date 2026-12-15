// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { api } from "../src/api.js";
import { InventoryPage } from "../src/pages/InventoryPage.jsx";

describe("Inventory product loading", function () {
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
    vi.restoreAllMocks();
  });

  function makeProduct(index) {
    return {
      product_id: "inv-prod-page-" + String(index),
      product_name: "Page Product " + String(index),
      barcode: "INV-PAG-" + String(index),
      base_unit: "piece",
      category_id: null,
      current_stock: 12,
      cost_price: 10,
      selling_price: 25,
      reorder_level: 5,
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

  function renderInventoryPage() {
    const props = {
      capabilities: {
        customer_credit: false,
        catalog_extras: false,
        selling_options: false,
        custom_amount_sales: false
      }
    };
    root.render(React.createElement(InventoryPage, props));
  }

  it("fetches every product page before showing inventory", async function () {
    const listProductsSpy = vi.spyOn(api, "listProducts").mockImplementation(function fetchPage(options) {
      if (options.offset === 0) {
        return Promise.resolve(makeFullPage());
      }
      return Promise.resolve([makeProduct(200)]);
    });
    vi.spyOn(api, "listUnits").mockResolvedValue([]);

    await act(async function () {
      renderInventoryPage();
    });

    expect(listProductsSpy).toHaveBeenCalledTimes(2);
    expect(listProductsSpy.mock.calls[0][0]).toEqual({ limit: 200, offset: 0 });
    expect(listProductsSpy.mock.calls[1][0]).toEqual({ limit: 200, offset: 200 });
    expect(container.textContent).toContain("Page Product 0");
    expect(container.textContent).toContain("Page Product 199");
    expect(container.textContent).toContain("Page Product 200");
  }, 15000);

  it("shows an error when a later product page fails", async function () {
    vi.spyOn(api, "listProducts").mockImplementation(function fetchPage(options) {
      if (options.offset === 0) {
        return Promise.resolve(makeFullPage());
      }
      return Promise.reject(new Error("Page unavailable"));
    });
    vi.spyOn(api, "listUnits").mockResolvedValue([]);

    await act(async function () {
      renderInventoryPage();
    });

    expect(container.textContent).toContain("Could not load products.");
    expect(container.textContent).toContain("Page unavailable");
    expect(container.textContent).not.toContain("Page Product 0");
  }, 15000);
});
