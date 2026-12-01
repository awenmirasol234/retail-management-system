export const COMMON_BASE_UNITS = [
  "Piece (pc)",
  "Pack",
  "Box",
  "Bottle",
  "Can",
  "Sachet",
  "Kilogram (kg)",
  "Gram (g)",
  "Liter (L)",
  "Milliliter (mL)",
  "Meter (m)",
  "Roll",
  "Dozen (doz)",
  "Pair",
  "Set",
  "Bundle",
  "Sack",
  "Case",
  "Carton",
  "Tray",
  "Gallon",
  "Pouch",
  "Tube",
  "Jar",
  "Bar",
  "Stick",
  "Ream",
  "Sheet"
];

export const PRODUCT_CATEGORIES = [
  "All",
  "Beverages",
  "Snacks",
  "Biscuits & Crackers",
  "Candies & Chocolates",
  "Canned Goods",
  "Instant Food",
  "Rice & Grains",
  "Condiments & Seasonings",
  "Cooking Essentials",
  "Bread & Bakery",
  "Frozen Goods",
  "Meat & Processed Foods",
  "Personal Care",
  "Laundry & Cleaning",
  "Household Supplies",
  "Kitchen Supplies",
  "Baby Products",
  "Health & Hygiene",
  "School & Office Supplies",
  "Cigarettes & Tobacco"
];

export const STOCK_LEVELS = {
  OUT: "OUT",
  LOW: "LOW",
  HEALTHY: "HEALTHY"
};

export function getStockLevel(product) {
  if (!product) {
    return STOCK_LEVELS.OUT;
  }
  const currentStock = Number(product.current_stock);
  const reorderLevel = Number(product.reorder_level);
  if (!Number.isFinite(currentStock) || currentStock <= 0) {
    return STOCK_LEVELS.OUT;
  }
  if (Number.isFinite(reorderLevel) && currentStock <= reorderLevel) {
    return STOCK_LEVELS.LOW;
  }
  return STOCK_LEVELS.HEALTHY;
}

export function filterProducts(products, query) {
  if (!products || !Array.isArray(products)) {
    return [];
  }
  let lowerQuery = "";
  if (typeof query === "string") {
    lowerQuery = query.trim().toLowerCase();
  }
  const results = [];
  for (let index = 0; index < products.length; index++) {
    const product = products[index];
    if (!product) {
      continue;
    }
    if (lowerQuery.length > 0) {
      let nameMatches = false;
      if (typeof product.product_name === "string") {
        nameMatches = product.product_name.toLowerCase().includes(lowerQuery);
      }
      let barcodeMatches = false;
      if (product.barcode !== null && product.barcode !== undefined) {
        barcodeMatches = String(product.barcode).toLowerCase().includes(lowerQuery);
      }
      if (!nameMatches && !barcodeMatches) {
        continue;
      }
    }
    results.push(product);
  }
  return results;
}

export function validateImageUrl(url) {
  if (url === undefined || url === null || typeof url !== "string") {
    return "";
  }
  const trimmed = url.trim();
  if (trimmed.length === 0) {
    return "";
  }
  if (!trimmed.startsWith("http://") && !trimmed.startsWith("https://")) {
    return "URL must start with http:// or https://";
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return "Only HTTP and HTTPS URLs are supported";
    }
    if (!parsed.hostname || parsed.hostname.length === 0) {
      return "Image URL must contain a valid domain name";
    }
  } catch (error) {
    return "Please enter a valid web URL";
  }
  return "";
}

export function calculatePosGridColumns(params) {
  let containerWidth = 0;
  if (params) {
    containerWidth = params.containerWidth;
  }
  let viewportWidth = containerWidth;
  if (params && typeof params.viewportWidth === "number") {
    viewportWidth = params.viewportWidth;
  } else if (typeof window !== "undefined" && typeof window.innerWidth === "number") {
    viewportWidth = window.innerWidth;
  }

  // Fallback for SSR or unmeasured container
  if (!containerWidth || containerWidth <= 0) {
    if (viewportWidth >= 1536) {
      return 8;
    }
    if (viewportWidth >= 1280) {
      return 6;
    }
    if (viewportWidth >= 1024) {
      return 5;
    }
    if (viewportWidth >= 640) {
      return 4;
    }
    return 2;
  }

  // 1. Mobile viewports (< 768px): preserve 2-column layout (1 column only if extremely narrow < 240px)
  if (viewportWidth < 768) {
    if (containerWidth < 240) {
      return 1;
    }
    return 2;
  }

  // 2. Tablet & Desktop viewports (>= 768px): compact 150px card width, gap 12px
  const cardWidth = 150;
  const gap = 12;
  const fitColumns = Math.floor((containerWidth + gap) / (cardWidth + gap));
  let columns = fitColumns;
  if (columns < 1) {
    columns = 1;
  }
  if (columns > 8) {
    columns = 8;
  }
  return columns;
}

export function buildRestockListRows(products) {
  if (!products || !Array.isArray(products)) {
    return [];
  }

  const rows = [];
  for (let index = 0; index < products.length; index++) {
    const product = products[index];
    if (!product) {
      continue;
    }
    if (product.is_active === false || product.is_active === 0) {
      continue;
    }
    if (getStockLevel(product) === STOCK_LEVELS.HEALTHY) {
      continue;
    }

    let currentStock = Number(product.current_stock);
    if (!Number.isFinite(currentStock)) {
      currentStock = 0;
    }
    let effectiveStock = currentStock;
    if (effectiveStock < 0) {
      effectiveStock = 0;
    }

    let reorderLevel = Number(product.reorder_level);
    if (!Number.isFinite(reorderLevel) || reorderLevel < 0) {
      reorderLevel = 0;
    }

    let targetStock = 1;
    if (reorderLevel > 0) {
      targetStock = reorderLevel * 2;
    }
    const suggestedQty = Math.max(1, Math.ceil(targetStock - effectiveStock));

    let unitCost = Number(product.cost_price);
    if (!Number.isFinite(unitCost) || unitCost < 0) {
      unitCost = 0;
    }
    const estimatedTotal = Math.round(suggestedQty * unitCost * 100) / 100;

    rows.push({
      product_name: product.product_name || "",
      barcode: product.barcode || "",
      base_unit: product.base_unit || "",
      current_stock: currentStock,
      reorder_level: reorderLevel,
      suggested_qty: suggestedQty,
      unit_cost: unitCost.toFixed(2),
      estimated_total: estimatedTotal.toFixed(2)
    });
  }

  return rows;
}
