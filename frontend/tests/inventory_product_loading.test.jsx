// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import * as api from "../src/api.js";

vi.mock("../src/api.js", { spy: true });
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
    vi.clearAllMocks();
    vi.unstubAllGlobals();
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
    const fetchMock = vi.fn(function (url) {
      const data = url.includes("offset=0") ? makeFullPage() : [makeProduct(200)];
      return Promise.resolve({
        ok: true,
        json: function () { return Promise.resolve({ data: data }); }
      });
    });
    vi.stubGlobal("fetch", fetchMock);
    api.listUnits.mockResolvedValue([]);

    await act(async function () {
      renderInventoryPage();
    });

    const productCalls = fetchMock.mock.calls.filter(function (c) {
      return String(c[0]).startsWith("/api/products?");
    });
    expect(productCalls).toHaveLength(2);
    expect(productCalls[0][0]).toBe("/api/products?limit=200&offset=0");
    expect(productCalls[1][0]).toBe("/api/products?limit=200&offset=200");
    expect(container.textContent).toContain("Page Product 0");
    expect(container.textContent).toContain("201 products");

    const searchInput = container.querySelector('input[placeholder="Search products or barcode..."]');
    expect(searchInput).not.toBeNull();
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    await act(async function () {
      setter.call(searchInput, "Page Product 200");
      searchInput.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(container.textContent).toContain("Page Product 200");
  }, 15000);

  it("shows an error when a later product page fails", async function () {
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
    api.listUnits.mockResolvedValue([]);

    await act(async function () {
      renderInventoryPage();
    });

    expect(container.textContent).toContain("Could not load products.");
    expect(container.textContent).toContain("Page unavailable");
    expect(container.textContent).not.toContain("Page Product 0");
  }, 15000);

  it("opens the Import Products modal from the Import / Export menu", async function () {
    HTMLDialogElement.prototype.showModal = function () {
      this.open = true;
    };
    HTMLDialogElement.prototype.close = function () {
      this.open = false;
    };
    api.listAllProducts.mockResolvedValue([]);
    api.listUnits.mockResolvedValue([]);

    await act(async function () {
      renderInventoryPage();
    });

    const menuButton = Array.from(container.querySelectorAll("button")).find(function (btn) {
      return btn.textContent.includes("Import / Export");
    });
    expect(menuButton).toBeTruthy();

    await act(async function () {
      menuButton.click();
    });

    const importButton = Array.from(container.querySelectorAll("button")).find(function (btn) {
      return btn.textContent.includes("Import Products");
    });
    expect(importButton).toBeTruthy();

    await act(async function () {
      importButton.click();
    });

    expect(container.textContent).toContain("Choose spreadsheet or drag & drop");
  });
});
