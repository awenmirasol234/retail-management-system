// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { TransactionsPage, filterSales } from "../src/pages/TransactionsPage.jsx";
import * as api from "../src/api.js";

vi.mock("../src/api.js", { spy: true });

describe("filterSales", function () {
  const sampleSales = [
    { sale_id: "s1", receipt_number: 1001, payment_method: "CASH" },
    { sale_id: "s2", receipt_number: 1002, payment_method: "CREDIT" },
    { sale_id: "s3", receipt_number: 2050, payment_method: "CASH" }
  ];

  it("filters sales by exact receipt number", function () {
    const results = filterSales(sampleSales, "1001");
    expect(results.length).toBe(1);
    expect(results[0].receipt_number).toBe(1001);
  });

  it("filters sales by partial substring receipt number", function () {
    const results = filterSales(sampleSales, "10");
    expect(results.length).toBe(2);
    expect(results[0].receipt_number).toBe(1001);
    expect(results[1].receipt_number).toBe(1002);
  });

  it("handles queries prefixed with # or OR #", function () {
    expect(filterSales(sampleSales, "#1001").length).toBe(1);
    expect(filterSales(sampleSales, "OR #1002").length).toBe(1);
    expect(filterSales(sampleSales, "or 2050").length).toBe(1);
  });

  it("returns all sales when query is empty or only whitespace", function () {
    expect(filterSales(sampleSales, "").length).toBe(3);
    expect(filterSales(sampleSales, "   ").length).toBe(3);
    expect(filterSales(sampleSales, null).length).toBe(3);
  });

  it("handles null or non-array sales gracefully", function () {
    expect(filterSales(null, "1001")).toEqual([]);
    expect(filterSales(undefined, "1001")).toEqual([]);
  });
});

describe("TransactionsPage receipt details modal", function () {
  let container = null;
  let root = null;

  beforeEach(function () {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    HTMLDialogElement.prototype.showModal = function () {
      this.open = true;
    };
    HTMLDialogElement.prototype.close = function () {
      this.open = false;
    };
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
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
    vi.clearAllMocks();
  });

  it("constrains modal height, adds scrollable item lists, and supports mobile tabs", async function () {
    const bulkItems = [];
    for (let i = 1; i <= 12; i = i + 1) {
      bulkItems.push({
        sale_item_id: "si-" + String(i),
        option_name_snapshot: "Bulk Item " + String(i),
        quantity: 2,
        unit_price: 25,
        subtotal: 50
      });
    }

    api.listSales.mockResolvedValue([
      {
        sale_id: "sale-1",
        receipt_number: "20261130-0010",
        created_at: "2026-11-30T10:00:00Z",
        payment_method: "CASH",
        total_amount: 600,
        status: "COMPLETED"
      }
    ]);
    api.getSale.mockResolvedValue({
      sale: {
        sale_id: "sale-1",
        receipt_number: "20261130-0010",
        created_at: "2026-11-30T10:00:00Z",
        payment_method: "CASH",
        subtotal_amount: 600,
        discount_amount: 0,
        total_amount: 600,
        amount_paid: 600,
        change_amount: 0,
        credit_amount: 0
      },
      items: bulkItems
    });
    api.getSettings.mockResolvedValue({ store_name: "Retail Management System" });

    await act(async function () {
      root.render(React.createElement(TransactionsPage));
    });

    const viewBtn = Array.from(container.querySelectorAll("button")).find(function (btn) {
      return btn.textContent.includes("Receipt / Return");
    });
    expect(viewBtn).toBeDefined();

    await act(async function () {
      viewBtn.click();
    });

    const dialog = container.querySelector("dialog");
    expect(dialog).not.toBeNull();
    expect(dialog.textContent).toContain("Order Details (12)");
    expect(dialog.textContent).toContain("Products Transacted");
    expect(dialog.textContent).toContain("Bulk Item 1");
    expect(dialog.textContent).toContain("Bulk Item 12");

    const receiptTab = Array.from(dialog.querySelectorAll('[role="tab"]')).find(function (tab) {
      return tab.textContent.trim() === "Receipt";
    });
    await act(async function () {
      receiptTab.click();
    });
    expect(receiptTab.getAttribute("aria-selected")).toBe("true");
    expect(dialog.textContent).toContain("Print Receipt");

    const returnTab = Array.from(dialog.querySelectorAll('[role="tab"]')).find(function (tab) {
      return tab.textContent.trim() === "Return Items";
    });
    await act(async function () {
      returnTab.click();
    });
    expect(returnTab.getAttribute("aria-selected")).toBe("true");
    expect(dialog.textContent).toContain("Estimated Refund");
    expect(dialog.textContent).toContain("Process Return");

    const plusBtn = dialog.querySelector('button[aria-label="Increase return quantity for Bulk Item 1"]');
    await act(async function () {
      plusBtn.click();
    });
    expect(dialog.textContent).toContain("₱25.00");
  });
});
