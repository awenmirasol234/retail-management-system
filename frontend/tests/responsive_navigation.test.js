// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { BottomNav } from "../src/components/BottomNav.jsx";
import { PageLayout } from "../src/components/PageLayout.jsx";
import { SearchInput } from "../src/components/SearchInput.jsx";
import { MultiTrendBarChart } from "../src/components/TrendBarChart.jsx";
import { AuditLogsPage } from "../src/pages/AuditLogsPage.jsx";
import { PosCheckoutModal } from "../src/components/PosCheckoutModal.jsx";
import { Sidebar } from "../src/components/Sidebar.jsx";
import { App } from "../src/App.jsx";
import { getFilteredNavItems, getPageDescription, getPageFromPath, getPageTitle, getPathFromPage, groupNavItems, isValidPage } from "../src/navigation.js";

describe("Responsive navigation & components", function () {
  let container = null;
  let root = null;

  beforeEach(function () {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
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
    if (container && container.parentNode) {
      container.parentNode.removeChild(container);
    }
    container = null;
    root = null;
  });

  it("renders BottomNav with 4 primary tabs and More button when more than 5 items exist", function () {
    const html = renderToString(
      React.createElement(BottomNav, {
        activePage: "pos",
        currentUser: { role: "OWNER" },
        onNavigate: function () {}
      })
    );
    expect(html).toContain("Dashboard");
    expect(html).toContain("POS");
    expect(html).toContain("Inventory");
    expect(html).toContain("Utang");
    expect(html).toContain("More");
    expect(html).toContain("grid-cols-5");
    expect(html).not.toContain("History");
    expect(html).not.toContain("Reports");
    expect(html).toContain("md:hidden");
  });

  it("renders all tabs directly in BottomNav without More for Cashier (5 items)", function () {
    const html = renderToString(
      React.createElement(BottomNav, {
        activePage: "pos",
        currentUser: { role: "CASHIER" },
        onNavigate: function () {}
      })
    );
    expect(html).toContain("Dashboard");
    expect(html).toContain("POS");
    expect(html).toContain("Inventory");
    expect(html).toContain("Utang");
    expect(html).toContain("History");
    expect(html).toContain("grid-cols-5");
    expect(html).not.toContain("More");
  });

  it("highlights active tab and More button when an overflow page is active", function () {
    const inventoryHtml = renderToString(
      React.createElement(BottomNav, {
        activePage: "inventory",
        currentUser: { role: "OWNER" },
        onNavigate: function () {}
      })
    );
    expect(inventoryHtml).toContain("text-white font-semibold");
    expect(inventoryHtml).toContain("text-[#B9F36B]");
    expect(inventoryHtml).toContain('aria-current="page"');

    const reportsHtml = renderToString(
      React.createElement(BottomNav, {
        activePage: "reports",
        currentUser: { role: "OWNER" },
        onNavigate: function () {}
      })
    );
    expect(reportsHtml).toContain("text-white font-semibold");
    expect(reportsHtml).toContain("text-[#B9F36B]");
  });

  it("opens More menu, navigates to overflow item, and closes on Escape", async function () {
    const onNavigate = vi.fn();

    await act(async function () {
      root.render(
        React.createElement(BottomNav, {
          activePage: "pos",
          currentUser: { role: "OWNER" },
          onNavigate: onNavigate
        })
      );
    });

    const buttons = Array.from(container.querySelectorAll("button"));
    const moreButton = buttons.find(function (btn) {
      return btn.textContent.includes("More");
    });
    expect(moreButton).toBeTruthy();
    expect(container.querySelector("#mobile-more-nav")).toBeNull();

    await act(async function () {
      moreButton.click();
    });

    const menu = container.querySelector("#mobile-more-nav");
    expect(menu).not.toBeNull();
    expect(menu.textContent).toContain("Transactions");
    expect(menu.textContent).toContain("Expenses");
    expect(menu.textContent).toContain("Reports");
    expect(menu.textContent).toContain("Settings");

    const reportsItem = Array.from(menu.querySelectorAll("button")).find(function (btn) {
      return btn.textContent.includes("Reports");
    });
    await act(async function () {
      reportsItem.click();
    });

    expect(onNavigate).toHaveBeenCalledWith("reports");
    expect(container.querySelector("#mobile-more-nav")).toBeNull();

    await act(async function () {
      moreButton.click();
    });
    expect(container.querySelector("#mobile-more-nav")).not.toBeNull();

    await act(async function () {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    expect(container.querySelector("#mobile-more-nav")).toBeNull();
  });

  it("renders PosCheckoutModal with ₱1,000 banknote preset and change section", function () {
    const html = renderToString(
      React.createElement(PosCheckoutModal, {
        open: true,
        paymentMethod: "CASH",
        total: 550,
        amountPaid: "1000",
        changePreview: 450,
        customerId: "",
        cashPart: "",
        submitting: false,
        onClose: function () {},
        onSubmit: function () {},
        onAmountPaidChange: function () {}
      })
    );
    expect(html).toContain("₱1,000");
    expect(html).toContain("Change");
    expect(html).toContain("₱450.00");
  });

  it("keeps page titles in the shared navigation config", function () {
    expect(getPageTitle("pos")).toBe("Point of Sale");
    expect(getPageTitle("customers")).toBe("Customer Credit");
    expect(getPageTitle("transactions")).toBe("Transactions");
    expect(getPageTitle("not-found")).toBe("Page Not Found");
    expect(getPageTitle("unknown")).toBe("Dashboard");
  });

  it("resolves paths with getPageFromPath", function () {
    expect(getPageFromPath("/")).toBe(null);
    expect(getPageFromPath("")).toBe(null);
    expect(getPageFromPath("/pos")).toBe("pos");
    expect(getPageFromPath("/inventory")).toBe("inventory");
    expect(getPageFromPath("/customers")).toBe("customers");
    expect(getPageFromPath("/transactions")).toBe("transactions");
    expect(getPageFromPath("/reports")).toBe("reports");
    expect(getPageFromPath("/404")).toBe("not-found");
    expect(getPageFromPath("/not-found")).toBe("not-found");
    expect(getPageFromPath("/non-existent-route")).toBe("not-found");
    expect(getPageFromPath("/settings/nested/deep")).toBe("not-found");
  });

  it("formats URLs with getPathFromPage", function () {
    expect(getPathFromPage("dashboard")).toBe("/");
    expect(getPathFromPage("pos")).toBe("/pos");
    expect(getPathFromPage("inventory")).toBe("/inventory");
    expect(getPathFromPage("not-found")).toBe("/404");
  });

  it("validates pages with isValidPage", function () {
    expect(isValidPage("pos")).toBe(true);
    expect(isValidPage("inventory")).toBe(true);
    expect(isValidPage("reports")).toBe(true);
    expect(isValidPage("audit-logs")).toBe(true);
    expect(isValidPage("invalid")).toBe(false);
    expect(isValidPage("")).toBe(false);
  });

  it("renders App without crashing on initial mount", function () {
    const html = renderToString(React.createElement(App));
    expect(typeof html).toBe("string");
    expect(html.length).toBeGreaterThan(0);
  });

  it("groups sidebar navigation by workflow and hides owner-only groups for cashiers", function () {
    const ownerGroups = groupNavItems(getFilteredNavItems("OWNER"));
    expect(ownerGroups.map(function (g) { return g.label; })).toEqual([
      "Daily Operations",
      "Inventory & Costs",
      "Store & Reports"
    ]);

    const cashierGroups = groupNavItems(getFilteredNavItems("CASHIER"));
    expect(cashierGroups.map(function (g) { return g.label; })).toEqual([
      "Daily Operations",
      "Inventory & Costs"
    ]);

    const sidebarHtml = renderToString(
      React.createElement(Sidebar, {
        activePage: "pos",
        currentUser: { full_name: "Maria Santos", role: "OWNER" },
        onNavigate: function () {}
      })
    );
    expect(sidebarHtml).toContain("Daily Operations");
    expect(sidebarHtml).toContain("Inventory &amp; Costs");
    expect(sidebarHtml).toContain("Store &amp; Reports");
    expect(getPageDescription("inventory")).toContain("Manage products");
  });
});

describe("Responsive layout breakpoints", function () {
  it("adapts Sidebar to compact icon rail on small tablets and caps PageLayout width on large monitors", function () {
    const sidebarHtml = renderToString(
      React.createElement(Sidebar, {
        activePage: "pos",
        currentUser: { full_name: "Maria Santos", role: "OWNER" },
        onNavigate: function () {}
      })
    );
    expect(sidebarHtml).toContain("w-20 lg:w-60");

    const layoutHtml = renderToString(
      React.createElement(PageLayout, { scroll: "mobile" }, React.createElement("div", null, "Body"))
    );
    expect(layoutHtml).toContain("overflow-y-auto md:overflow-hidden");
    expect(layoutHtml).toContain("max-w-[1520px]");
  });

  it("hides SearchInput keyboard shortcut hint below md and adapts checkout and charts for mobile", function () {
    const searchHtml = renderToString(
      React.createElement(SearchInput, {
        value: "",
        onChange: function () {},
        shortcutHint: "Ctrl K"
      })
    );
    expect(searchHtml).toContain("hidden -translate-y-1/2");
    expect(searchHtml).toContain("md:inline-block");

    const checkoutHtml = renderToString(
      React.createElement(PosCheckoutModal, {
        open: true,
        paymentMethod: "CASH",
        total: 100,
        amountPaid: "100",
        onClose: function () {},
        onSubmit: function () {},
        onAmountPaidChange: function () {}
      })
    );
    expect(checkoutHtml).toContain("md:grid-cols-[minmax(0,9fr)_minmax(0,11fr)]");
    expect(checkoutHtml).toContain("flex-col-reverse sm:flex-row");

    const auditHtml = renderToString(React.createElement(AuditLogsPage));
    expect(auditHtml).toContain("md:hidden");
    expect(auditHtml).toContain("hidden min-h-0 flex-1 flex-col overflow-hidden");

    const bars = [];
    for (let i = 1; i <= 15; i = i + 1) {
      bars.push({ label: "Day " + String(i), shortLabel: String(i), sales: i * 10, profit: i * 3 });
    }
    const barChartHtml = renderToString(React.createElement(MultiTrendBarChart, { data: bars }));
    expect(barChartHtml).toContain("overflow-x-auto");
    expect(barChartHtml).toContain("min-w-[540px]");
  });
});
