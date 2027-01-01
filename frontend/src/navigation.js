import {
  BarChart3,
  ClipboardList,
  LayoutDashboard,
  Package,
  Receipt,
  Settings,
  ShoppingBag,
  Users,
  WalletCards
} from "lucide-react";

export const NAV_GROUPS = [
  { key: "operations", label: "Daily Operations" },
  { key: "management", label: "Inventory & Costs" },
  { key: "admin", label: "Store & Reports" }
];

export const NAV_ITEMS = [
  {
    key: "dashboard",
    label: "Dashboard",
    shortLabel: "Dashboard",
    pageTitle: "Dashboard",
    description: "Daily store summary, sales trends, and stock alerts",
    group: "operations",
    icon: LayoutDashboard
  },
  {
    key: "pos",
    label: "POS",
    shortLabel: "POS",
    pageTitle: "Point of Sale",
    description: "Scan barcodes or tap products to ring up a sale",
    group: "operations",
    icon: ShoppingBag
  },
  {
    key: "inventory",
    label: "Inventory",
    shortLabel: "Inventory",
    pageTitle: "Inventory",
    description: "Manage products, prices, stock levels, and restocking",
    group: "management",
    icon: Package
  },
  {
    key: "customers",
    label: "Customers",
    shortLabel: "Utang",
    pageTitle: "Customer Credit",
    description: "Track customer balances (utang), credit limits, and payments",
    group: "operations",
    icon: Users,
    capability: "customer_credit"
  },
  {
    key: "transactions",
    label: "Transactions",
    shortLabel: "History",
    pageTitle: "Transactions",
    description: "Review completed receipts and process customer returns",
    group: "operations",
    icon: Receipt
  },
  {
    key: "expenses",
    label: "Expenses",
    shortLabel: "Expenses",
    pageTitle: "Expenses",
    description: "Track operating costs and cash paid from the drawer",
    group: "management",
    icon: WalletCards,
    roles: ["OWNER"]
  },
  {
    key: "reports",
    label: "Reports",
    shortLabel: "Reports",
    pageTitle: "Reports",
    description: "Analyze sales, profit, inventory value, and stock history",
    group: "admin",
    icon: BarChart3,
    roles: ["OWNER"]
  },
  {
    key: "settings",
    label: "Settings",
    shortLabel: "Settings",
    pageTitle: "Store Settings",
    description: "Configure store details, receipts, printer, staff, and backups",
    group: "admin",
    icon: Settings,
    roles: ["OWNER"]
  },
  {
    key: "audit-logs",
    label: "Audit Log",
    shortLabel: "Audit",
    pageTitle: "Audit Log",
    description: "Review activity across the store",
    group: "admin",
    icon: ClipboardList,
    roles: ["OWNER"]
  }
];

export const DEFAULT_CAPABILITIES = {
  cash_drawer: true,
  customer_credit: true,
  selling_options: true,
  custom_amount_sales: true,
  catalog_extras: true,
  product_images: true,
  database_backup: true
};

function isCapabilityEnabled(item, capabilities) {
  if (!item.capability || !capabilities) {
    return true;
  }
  return capabilities[item.capability] !== false;
}

export function isValidPage(pageKey) {
  if (!pageKey) {
    return false;
  }
  for (let index = 0; index < NAV_ITEMS.length; index = index + 1) {
    if (NAV_ITEMS[index].key === pageKey) {
      return true;
    }
  }
  return false;
}

export function getFilteredNavItems(role, capabilities) {
  const filtered = [];
  for (let index = 0; index < NAV_ITEMS.length; index = index + 1) {
    const item = NAV_ITEMS[index];
    let roleAllowed = true;
    if (role && role !== "OWNER" && item.roles && !item.roles.includes(role)) {
      roleAllowed = false;
    }
    if (roleAllowed && isCapabilityEnabled(item, capabilities)) {
      filtered.push(item);
    }
  }
  return filtered;
}

export function isPageEnabled(pageKey, capabilities) {
  for (let index = 0; index < NAV_ITEMS.length; index = index + 1) {
    if (NAV_ITEMS[index].key === pageKey) {
      return isCapabilityEnabled(NAV_ITEMS[index], capabilities);
    }
  }
  return true;
}

export function getPageTitle(pageKey) {
  if (pageKey === "not-found") {
    return "Page Not Found";
  }
  for (let index = 0; index < NAV_ITEMS.length; index = index + 1) {
    if (NAV_ITEMS[index].key === pageKey) {
      return NAV_ITEMS[index].pageTitle;
    }
  }
  return "Dashboard";
}

export function getPageDescription(pageKey) {
  for (let index = 0; index < NAV_ITEMS.length; index = index + 1) {
    if (NAV_ITEMS[index].key === pageKey) {
      return NAV_ITEMS[index].description || "";
    }
  }
  return "";
}

export function groupNavItems(items) {
  const groups = [];
  for (let g = 0; g < NAV_GROUPS.length; g = g + 1) {
    const groupDef = NAV_GROUPS[g];
    const matched = [];
    for (let i = 0; i < items.length; i = i + 1) {
      if (items[i].group === groupDef.key) {
        matched.push(items[i]);
      }
    }
    if (matched.length > 0) {
      groups.push({
        key: groupDef.key,
        label: groupDef.label,
        items: matched
      });
    }
  }
  return groups;
}

export function getPageFromPath(pathname) {
  if (!pathname || pathname === "/" || pathname === "") {
    return null;
  }
  const clean = pathname.replace(/^\/+|\/+$/g, "").toLowerCase();
  if (clean === "404" || clean === "not-found") {
    return "not-found";
  }
  if (isValidPage(clean)) {
    return clean;
  }
  return "not-found";
}

export function getPathFromPage(pageKey) {
  if (!pageKey || pageKey === "dashboard") {
    return "/";
  }
  if (pageKey === "not-found") {
    return "/404";
  }
  return "/" + pageKey;
}
