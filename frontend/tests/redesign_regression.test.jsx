// @vitest-environment jsdom

import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DashboardPage } from "../src/pages/DashboardPage.jsx";
import { InventoryPage } from "../src/pages/InventoryPage.jsx";
import { PosPage } from "../src/pages/PosPage.jsx";
import { ReportsPage } from "../src/pages/ReportsPage.jsx";
import { SettingsPage } from "../src/pages/SettingsPage.jsx";
import { TransactionsPage } from "../src/pages/TransactionsPage.jsx";
import { UserManagementModal } from "../src/components/UserManagementModal.jsx";

const owner = { user_id: "owner-1", username: "owner", full_name: "Store Owner", role: "OWNER" };

let root;
let container;

beforeEach(function setup() {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const storage = new Map();
  vi.stubGlobal("localStorage", {
    getItem(key) {
      return storage.get(key) ?? null;
    },
    setItem(key, value) {
      storage.set(key, String(value));
    },
    removeItem(key) {
      storage.delete(key);
    }
  });
  if (typeof HTMLDialogElement !== "undefined") {
    HTMLDialogElement.prototype.showModal = function showModal() {
      this.open = true;
    };
    HTMLDialogElement.prototype.close = function close() {
      this.open = false;
    };
  }
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async function teardown() {
  if (root) {
    await act(async function unmount() {
      root.unmount();
    });
  }
  if (container && container.parentNode) {
    container.parentNode.removeChild(container);
  }
  root = null;
  container = null;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function render(element) {
  await act(async function doRender() {
    root.render(element);
  });
}

function findButton(textOrAria, scope = container) {
  return Array.from(scope.querySelectorAll("button")).find(function matchBtn(el) {
    return (
      el.textContent.trim() === textOrAria ||
      el.getAttribute("aria-label") === textOrAria ||
      el.textContent.includes(textOrAria)
    );
  });
}

async function clickButton(textOrAria, scope = container) {
  const btn = findButton(textOrAria, scope);
  expect(btn).toBeTruthy();
  await act(async function doClick() {
    btn.click();
  });
}

function openDialog() {
  return container.querySelector("dialog[open]:not(.pointer-events-none)");
}

function setInputValue(input, value) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
  setter.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

describe("Frontend redesign full regression suite", function () {
  it("DashboardPage displays stock alert banner, view-all overflow link, and retry on error", async function () {
    const lowProducts = [];
    for (let i = 1; i <= 8; i = i + 1) {
      let stockQty = 3;
      if (i <= 2) {
        stockQty = 0;
      }
      lowProducts.push({
        product_id: "p-" + String(i),
        product_name: "Item " + String(i),
        base_unit: "pc",
        current_stock: stockQty,
        reorder_level: 5
      });
    }

    let shouldFail = true;
    vi.stubGlobal("fetch", vi.fn(async function mockFetch(url) {
      if (shouldFail) {
        return Response.json({ error: { message: "Server offline" } }, { status: 500 });
      }
      if (url.startsWith("/api/reports/summary")) {
        return Response.json({
          data: {
            gross_sales: 500,
            sale_count: 5,
            total_items_sold: 10,
            net_profit: 120,
            cash_sales: 500,
            credit_sales: 0
          }
        });
      }
      if (url === "/api/products/low-stock") {
        return Response.json({ data: lowProducts });
      }
      return Response.json({ data: [] });
    }));

    const onNavigate = vi.fn();
    await render(<DashboardPage currentUser={owner} onNavigate={onNavigate} />);
    expect(container.textContent).toContain("Server offline");
    expect(findButton("Retry")).toBeTruthy();

    shouldFail = false;
    await clickButton("Retry");
    expect(container.textContent).toContain("Attention needed: 2 products are out of stock and 6 products are running low.");
    expect(container.textContent).toContain("Showing 6 of 8 alerts — View all in Inventory");

    await clickButton("Open POS");
    expect(onNavigate).toHaveBeenCalledWith("pos");
  });

  it("PosPage shows shift reminder when no shift is open and distinguishes low-stock badges", async function () {
    vi.stubGlobal("fetch", vi.fn(async function mockFetch(url) {
      if (url.startsWith("/api/products?")) {
        return Response.json({
          data: [
            {
              product_id: "p-low",
              product_name: "Cooking Oil",
              base_unit: "Bottle",
              current_stock: 2,
              reorder_level: 5,
              selling_price: 45,
              is_active: true
            }
          ]
        });
      }
      if (url.startsWith("/api/products/p-low/options")) {
        return Response.json({
          data: [
            { option_id: "opt-1", option_name: "Half Bottle", quantity: 0.5, price: 25, is_active: true }
          ]
        });
      }
      return Response.json({ data: [] });
    }));

    const onOpenShiftModal = vi.fn();
    await render(
      <PosPage
        currentUser={owner}
        cashDrawerEnabled={true}
        activeShift={null}
        onOpenShiftModal={onOpenShiftModal}
      />
    );

    expect(container.textContent).toContain("No cash drawer shift is open");
    expect(container.textContent).toContain("Low: 2");
    await clickButton("Open Shift");
    expect(onOpenShiftModal).toHaveBeenCalledTimes(1);

    await clickButton("Add Cooking Oil to cart");
    const dialog = openDialog();
    expect(dialog).not.toBeNull();
    expect(dialog.textContent).toContain("Available Stock");
    expect(dialog.textContent).toContain("2 Bottles");
  });

  it("InventoryPage filters by stock status, sorts, paginates, and confirms deletion via ConfirmModal", async function () {
    const products = [];
    for (let i = 1; i <= 27; i = i + 1) {
      const padded = String(i).padStart(2, "0");
      let stockVal = 20;
      if (i === 27) {
        stockVal = 0;
      } else if (i === 26) {
        stockVal = 2;
      }
      products.push({
        product_id: "inv-" + padded,
        product_name: "Product " + padded,
        base_unit: "pc",
        current_stock: stockVal,
        reorder_level: 5,
        cost_price: 10,
        selling_price: 15,
        is_active: i !== 25
      });
    }

    vi.stubGlobal("fetch", vi.fn(async function mockFetch(url, options) {
      if (url.startsWith("/api/products?")) {
        return Response.json({ data: products });
      }
      if (url === "/api/products/inv-01" && options && options.method === "DELETE") {
        return Response.json({ data: { deleted: true } });
      }
      return Response.json({ data: [] });
    }));

    await render(<InventoryPage currentUser={owner} />);
    expect(container.textContent).toContain("1–25 of 27 products");
    expect(container.textContent).toContain("Product 01");
    expect(container.textContent).not.toContain("Product 27");

    await clickButton("Next page");
    expect(container.textContent).toContain("26–27 of 27 products");
    expect(container.textContent).toContain("Product 27");

    await clickButton("Out of Stock");
    expect(container.textContent).toContain("Product 27");
    expect(container.textContent).not.toContain("Product 01");

    await clickButton("All");
    await clickButton("Edit Product 01");
    const editDialog = openDialog();
    expect(editDialog).not.toBeNull();
    expect(editDialog.querySelector("h2").textContent).toBe("Edit Product");
    await clickButton("Cancel", editDialog);
    expect(openDialog()).toBeNull();

    await clickButton("More actions for Product 01");
    const actionMenu = container.querySelector('[role="menu"]');
    expect(actionMenu).not.toBeNull();
    expect(actionMenu.textContent).not.toContain("Edit Product");
    expect(actionMenu.textContent).toContain("Selling Options");
    expect(actionMenu.textContent).toContain("Adjust Stock");
    expect(actionMenu.textContent).toContain("Remove Product");

    await clickButton("Remove Product");
    const dialog = openDialog();
    expect(dialog).not.toBeNull();
    expect(dialog.textContent).toContain("Are you sure you want to remove Product 01");
    await clickButton("Remove Product", dialog);
    expect(fetch.mock.calls.some(function ([url, options]) {
      return url === "/api/products/inv-01" && options && options.method === "DELETE";
    })).toBe(true);
  });

  it("TransactionsPage displays plain-language status/payment badges and validates return remarks", async function () {
    vi.stubGlobal("fetch", vi.fn(async function mockFetch(url, options) {
      if (url.startsWith("/api/sales?")) {
        return Response.json({
          data: [
            {
              sale_id: "s-1",
              receipt_number: "00010",
              created_at: "2026-12-30T10:00:00Z",
              payment_method: "CREDIT",
              status: "PARTIALLY_RETURNED",
              total_amount: 100,
              change_amount: 0
            },
            {
              sale_id: "s-2",
              receipt_number: "00011",
              created_at: "2026-12-30T11:00:00Z",
              payment_method: "CASH",
              status: "COMPLETED",
              total_amount: 50,
              change_amount: 50
            }
          ]
        });
      }
      if (url === "/api/sales/s-2") {
        return Response.json({
          data: {
            sale: {
              sale_id: "s-2",
              receipt_number: "00011",
              created_at: "2026-12-30T11:00:00Z",
              payment_method: "CASH",
              status: "COMPLETED",
              subtotal_amount: 50,
              discount_amount: 0,
              total_amount: 50,
              amount_paid: 100,
              change_amount: 50
            },
            items: [
              {
                sale_item_id: "si-1",
                product_name: "Crackers",
                option_name_snapshot: "1 Pack",
                quantity: 2,
                unit_price: 25,
                subtotal: 50
              }
            ]
          }
        });
      }
      if (url === "/api/sales/s-2/returns" && options && options.method === "POST") {
        return Response.json({
          data: {
            return_record: {
              total_refund_amount: 25,
              cash_refund_amount: 25,
              credit_refund_amount: 0
            }
          }
        });
      }
      return Response.json({ data: [] });
    }));

    await render(<TransactionsPage currentUser={owner} />);
    expect(container.textContent).toContain("Utang");
    expect(container.textContent).toContain("Partial Return");
    expect(container.textContent).toContain("Completed");

    const receiptBtns = Array.from(container.querySelectorAll("button")).filter(function (b) {
      return b.textContent.includes("Receipt / Return");
    });
    await act(async function openSecond() {
      receiptBtns[1].click();
    });

    const dialog = openDialog();
    expect(dialog).not.toBeNull();
    await clickButton("Return Items", dialog);

    const qtyInput = dialog.querySelector('input[type="number"]');
    await act(async function enterQty() {
      setInputValue(qtyInput, "1");
    });

    const form = dialog.querySelector("form");
    await act(async function submitMissingRemarks() {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(dialog.querySelector('[role="alert"]').textContent).toContain("Please enter a reason or remarks");

    const remarksInput = dialog.querySelector('input[placeholder="e.g. Damaged pack"]');
    await act(async function enterRemarks() {
      setInputValue(remarksInput, "Damaged pack");
    });
    await act(async function submitValidReturn() {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(dialog.textContent).toContain("Return processed. Refund: ₱25.00");
  });

  it("ReportsPage validates custom date range and provides Inventory Health shortcut", async function () {
    vi.stubGlobal("fetch", vi.fn(async function mockFetch(url) {
      if (url.startsWith("/api/reports/summary")) {
        return Response.json({
          data: {
            gross_sales: 100,
            net_sales: 100,
            net_profit: 30,
            cogs: 70,
            total_discount: 0,
            total_refunds: 0,
            sale_count: 1,
            inventory_valuation: 500,
            active_product_count: 10,
            low_stock_count: 2,
            out_of_stock_count: 1
          }
        });
      }
      return Response.json({ data: [] });
    }));

    const onNavigate = vi.fn();
    await render(<ReportsPage currentUser={owner} onNavigate={onNavigate} />);

    await clickButton("Custom");
    const dialog = openDialog();
    const dateInputs = dialog.querySelectorAll('input[type="date"]');
    await act(async function setInvalidRange() {
      setInputValue(dateInputs[0], "2026-12-31");
      setInputValue(dateInputs[1], "2026-12-01");
    });
    await clickButton("Apply Filter", dialog);
    expect(dialog.querySelector('[role="alert"]').textContent).toContain("Start date cannot be after end date.");
    await clickButton("Cancel", dialog);

    await clickButton("Inventory Health");
    await clickButton("View Low Stock in Inventory");
    expect(onNavigate).toHaveBeenCalledWith("inventory");
  });

  it("SettingsPage tracks unsaved changes and supports discarding changes", async function () {
    vi.stubGlobal("fetch", vi.fn(async function mockFetch() {
      return Response.json({
        data: {
          store_name: "Aling Maria Store",
          tagline: "Fresh daily",
          address: "",
          phone: "",
          tax_number: "",
          receipt_header: "",
          receipt_footer: "",
          default_low_stock_threshold: 5,
          sound_enabled: 1,
          show_cashier_on_receipt: 1,
          cloud_sync_enabled: 0,
          cloud_sync_url: "",
          cloud_sync_interval: "OFF"
        }
      });
    }));

    await render(<SettingsPage currentUser={owner} />);
    expect(container.textContent).toContain("All settings are up to date.");
    expect(container.textContent).not.toContain("Unsaved changes");

    const storeInput = container.querySelector('input[placeholder="Store Name"]');
    await act(async function editStoreName() {
      setInputValue(storeInput, "Updated Store Name");
    });
    expect(container.textContent).toContain("Unsaved changes");
    expect(container.textContent).toContain("You have unsaved changes.");

    await clickButton("Discard Changes");
    expect(storeInput.value).toBe("Aling Maria Store");
    expect(container.textContent).toContain("All settings are up to date.");
  });

  it("UserManagementModal requires confirmation before deactivating a staff member", async function () {
    let activeState = true;
    vi.stubGlobal("fetch", vi.fn(async function mockFetch(url, options) {
      if (url === "/api/users" && (!options || !options.method || options.method === "GET")) {
        return Response.json({
          data: [
            owner,
            {
              user_id: "cashier-1",
              username: "juan",
              full_name: "Juan Dela Cruz",
              role: "CASHIER",
              is_active: activeState
            }
          ]
        });
      }
      if (url === "/api/users/cashier-1" && options && options.method === "PATCH") {
        activeState = false;
        return Response.json({
          data: {
            user_id: "cashier-1",
            username: "juan",
            full_name: "Juan Dela Cruz",
            role: "CASHIER",
            is_active: false
          }
        });
      }
      return Response.json({ data: [] });
    }));

    await render(
      <UserManagementModal open={true} currentUser={owner} onClose={function () {}} />
    );
    expect(container.textContent).toContain("Juan Dela Cruz");
    await clickButton("Deactivate");

    const dialogs = container.querySelectorAll("dialog[open]");
    const confirmDialog = dialogs[dialogs.length - 1];
    expect(confirmDialog.textContent).toContain("Deactivate Staff Account");
    expect(confirmDialog.textContent).toContain("Juan Dela Cruz");

    await clickButton("Deactivate Account", confirmDialog);
    expect(fetch.mock.calls.some(function ([url, options]) {
      return url === "/api/users/cashier-1" && options && options.method === "PATCH";
    })).toBe(true);
  });

  it("UserManagementModal lets the owner reset another user's PIN", async function () {
    const users = [
      owner,
      {
        user_id: "cashier-1",
        username: "juan",
        full_name: "Juan Dela Cruz",
        role: "CASHIER",
        is_active: true
      }
    ];
    const fetchMock = vi.fn(async function mockFetch(url, options) {
      if (url === "/api/users" && (!options || !options.method || options.method === "GET")) {
        return Response.json({ data: users });
      }
      if (url === "/api/users/cashier-1" && options && options.method === "PATCH") {
        expect(JSON.parse(options.body)).toEqual({ pin: "9999" });
        return Response.json({ data: users[1] });
      }
      return Response.json({ data: [] });
    });
    vi.stubGlobal("fetch", fetchMock);

    await render(
      <UserManagementModal open={true} currentUser={owner} onClose={function () {}} />
    );
    await clickButton("Reset PIN");

    const dialogs = container.querySelectorAll("dialog[open]");
    const resetDialog = dialogs[dialogs.length - 1];
    expect(resetDialog.textContent).toContain("Reset User PIN");

    const newPinInput = resetDialog.querySelector('input[placeholder="Enter new PIN"]');
    const confirmPinInput = resetDialog.querySelector('input[placeholder="Re-enter new PIN"]');
    await act(async function setResetPinInputs() {
      setInputValue(newPinInput, "9999");
      setInputValue(confirmPinInput, "9999");
    });

    await clickButton("Reset PIN", resetDialog);

    expect(fetchMock.mock.calls.some(function ([url, options]) {
      return url === "/api/users/cashier-1" &&
        options &&
        options.method === "PATCH" &&
        JSON.parse(options.body).pin === "9999";
    })).toBe(true);
    expect(container.textContent).toContain("PIN reset for Juan Dela Cruz");
  });
});
