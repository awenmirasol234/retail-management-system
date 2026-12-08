import { formatQuantity, formatSmartDateTime } from "./format.js";

const ESC = 0x1b;
const GS = 0x1d;

export function getPaperColumns(paperWidth) {
  if (paperWidth === "80mm") {
    return 48;
  }
  return 32;
}

export function sanitizeEscPosText(input) {
  if (input === undefined || input === null) {
    return "";
  }
  const raw = String(input).replace(/₱/g, "P");
  let output = "";
  for (let i = 0; i < raw.length; i = i + 1) {
    const code = raw.charCodeAt(i);
    if (code >= 0x20 && code <= 0x7e) {
      output = output + raw.charAt(i);
    } else if (code === 0x0a || code === 0x0d || code === 0x09) {
      output = output + " ";
    } else {
      output = output + "?";
    }
  }
  return output;
}

export function formatEscPosAmount(amount) {
  let num = Number(amount);
  if (!Number.isFinite(num)) {
    num = 0;
  }
  const isNegative = num < 0;
  const absNum = Math.abs(num);
  const formatted = absNum.toLocaleString("en-PH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
  if (isNegative) {
    return "-P" + formatted;
  }
  return "P" + formatted;
}

export function wrapText(text, width) {
  const clean = sanitizeEscPosText(text).trim();
  if (!clean) {
    return [];
  }
  let maxCols = Number(width);
  if (!Number.isInteger(maxCols) || maxCols < 8) {
    maxCols = 32;
  }

  const words = clean.split(/\s+/);
  const lines = [];
  let current = "";

  for (let i = 0; i < words.length; i = i + 1) {
    const word = words[i];
    if (word.length > maxCols) {
      if (current) {
        lines.push(current);
        current = "";
      }
      let offset = 0;
      while (offset < word.length) {
        lines.push(word.slice(offset, offset + maxCols));
        offset = offset + maxCols;
      }
      continue;
    }

    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxCols) {
      current = current + " " + word;
    } else {
      lines.push(current);
      current = word;
    }
  }

  if (current) {
    lines.push(current);
  }
  return lines;
}

export function formatTwoColumnLine(leftText, rightText, width) {
  let maxCols = Number(width);
  if (!Number.isInteger(maxCols) || maxCols < 8) {
    maxCols = 32;
  }

  const cleanRight = sanitizeEscPosText(rightText).trim();
  let cleanLeft = sanitizeEscPosText(leftText).trim();

  if (cleanRight.length >= maxCols) {
    return cleanRight.slice(0, maxCols);
  }

  const maxLeft = maxCols - cleanRight.length - 1;
  if (cleanLeft.length > maxLeft) {
    if (maxLeft > 3) {
      cleanLeft = cleanLeft.slice(0, maxLeft - 3) + "...";
    } else {
      cleanLeft = cleanLeft.slice(0, maxLeft);
    }
  }

  const spacesNeeded = maxCols - cleanLeft.length - cleanRight.length;
  let padding = "";
  for (let i = 0; i < spacesNeeded; i = i + 1) {
    padding = padding + " ";
  }
  return cleanLeft + padding + cleanRight;
}

function createByteBuilder() {
  const chunks = [];

  function pushBytes(arr) {
    for (let i = 0; i < arr.length; i = i + 1) {
      chunks.push(arr[i] & 0xff);
    }
  }

  function pushText(str) {
    const clean = sanitizeEscPosText(str);
    for (let i = 0; i < clean.length; i = i + 1) {
      chunks.push(clean.charCodeAt(i) & 0xff);
    }
  }

  function pushLine(str) {
    pushText(str);
    chunks.push(0x0a);
  }

  function init() {
    pushBytes([ESC, 0x40]);
  }

  function alignLeft() {
    pushBytes([ESC, 0x61, 0x00]);
  }

  function alignCenter() {
    pushBytes([ESC, 0x61, 0x01]);
  }

  function bold(enabled) {
    if (enabled) {
      pushBytes([ESC, 0x45, 0x01]);
    } else {
      pushBytes([ESC, 0x45, 0x00]);
    }
  }

  function feedAndCut() {
    pushBytes([0x0a, 0x0a, 0x0a]);
    pushBytes([GS, 0x56, 0x42, 0x00]);
  }

  function openCashDrawer() {
    pushBytes([ESC, 0x70, 0x00, 0x19, 0xfa]);
  }

  function build() {
    return new Uint8Array(chunks);
  }

  return {
    pushLine: pushLine,
    init: init,
    alignLeft: alignLeft,
    alignCenter: alignCenter,
    bold: bold,
    feedAndCut: feedAndCut,
    openCashDrawer: openCashDrawer,
    build: build
  };
}

function makeDivider(cols) {
  let line = "";
  for (let i = 0; i < cols; i = i + 1) {
    line = line + "-";
  }
  return line;
}

export function buildReceiptEscPosBytes(options) {
  let safeOptions = options;
  if (!safeOptions) {
    safeOptions = {};
  }
  const sale = safeOptions.sale;
  if (!sale) {
    throw new Error("Sale record is required for receipt printing");
  }

  let items = [];
  if (Array.isArray(safeOptions.items)) {
    items = safeOptions.items;
  }
  const settings = safeOptions.storeSettings || {};
  const cols = getPaperColumns(safeOptions.paperWidth);
  const divider = makeDivider(cols);

  let storeName = "RETAIL MANAGEMENT SYSTEM";
  if (settings.store_name) {
    storeName = String(settings.store_name).toUpperCase();
  }

  const builder = createByteBuilder();
  builder.init();
  builder.alignCenter();
  builder.bold(true);
  const nameLines = wrapText(storeName, cols);
  for (let i = 0; i < nameLines.length; i = i + 1) {
    builder.pushLine(nameLines[i]);
  }
  builder.bold(false);

  if (settings.tagline) {
    const taglineLines = wrapText(settings.tagline, cols);
    for (let i = 0; i < taglineLines.length; i = i + 1) {
      builder.pushLine(taglineLines[i]);
    }
  }

  if (settings.address) {
    const addressLines = wrapText(settings.address, cols);
    for (let i = 0; i < addressLines.length; i = i + 1) {
      builder.pushLine(addressLines[i]);
    }
  }

  if (settings.phone) {
    builder.pushLine(sanitizeEscPosText("Tel: " + settings.phone));
  }

  if (settings.tax_number) {
    builder.pushLine(sanitizeEscPosText("TIN: " + settings.tax_number));
  }

  if (settings.receipt_header) {
    const headerLines = wrapText(settings.receipt_header, cols);
    for (let i = 0; i < headerLines.length; i = i + 1) {
      builder.pushLine(headerLines[i]);
    }
  }

  builder.bold(true);
  builder.pushLine("OR #" + sanitizeEscPosText(sale.receipt_number));
  builder.bold(false);

  if (sale.created_at) {
    builder.pushLine(sanitizeEscPosText(formatSmartDateTime(sale.created_at)));
  }

  let showCashier = true;
  if (settings.show_cashier_on_receipt === 0) {
    showCashier = false;
  }
  if (showCashier) {
    let cashierName = "Staff";
    if (sale.cashier_name) {
      cashierName = sale.cashier_name;
    } else if (sale.created_by) {
      cashierName = sale.created_by;
    }
    builder.pushLine(sanitizeEscPosText("Cashier: " + cashierName));
  }

  builder.alignLeft();
  builder.pushLine(divider);

  for (let i = 0; i < items.length; i = i + 1) {
    const item = items[i];
    let itemName = item.option_name_snapshot || "Item";
    let unitSuffix = "";
    if (item.product_name) {
      itemName = item.product_name;
      if (item.option_name_snapshot) {
        unitSuffix = " " + item.option_name_snapshot;
      }
    }
    const subtotalText = formatEscPosAmount(item.subtotal);
    builder.pushLine(formatTwoColumnLine(itemName, subtotalText, cols));
    const qtyDetail = "  " + formatQuantity(item.quantity) + sanitizeEscPosText(unitSuffix) + " x " + formatEscPosAmount(item.unit_price);
    builder.pushLine(qtyDetail);
  }

  builder.pushLine(divider);
  builder.pushLine(formatTwoColumnLine("Subtotal", formatEscPosAmount(sale.subtotal_amount), cols));

  if (Number(sale.discount_amount) > 0) {
    builder.pushLine(formatTwoColumnLine("Discount", "-" + formatEscPosAmount(sale.discount_amount), cols));
  }

  builder.bold(true);
  builder.pushLine(formatTwoColumnLine("TOTAL", formatEscPosAmount(sale.total_amount), cols));
  builder.bold(false);

  builder.pushLine(formatTwoColumnLine("Payment", sale.payment_method || "CASH", cols));
  builder.pushLine(formatTwoColumnLine("Cash Paid", formatEscPosAmount(sale.amount_paid), cols));

  if (Number(sale.credit_amount) > 0) {
    builder.pushLine(formatTwoColumnLine("Credit (Utang)", formatEscPosAmount(sale.credit_amount), cols));
  }

  builder.bold(true);
  builder.pushLine(formatTwoColumnLine("Change", formatEscPosAmount(sale.change_amount), cols));
  builder.bold(false);

  if (settings.receipt_footer) {
    builder.pushLine(divider);
    builder.alignCenter();
    const footerLines = wrapText(settings.receipt_footer, cols);
    for (let i = 0; i < footerLines.length; i = i + 1) {
      builder.pushLine(footerLines[i]);
    }
  }

  if (safeOptions.openCashDrawer) {
    builder.openCashDrawer();
  }
  builder.feedAndCut();

  return builder.build();
}

export function buildTestPrintBytes(options) {
  let safeOptions = options;
  if (!safeOptions) {
    safeOptions = {};
  }
  const cols = getPaperColumns(safeOptions.paperWidth);
  const divider = makeDivider(cols);
  let storeName = "RETAIL MANAGEMENT SYSTEM";
  if (safeOptions.storeName) {
    storeName = String(safeOptions.storeName).toUpperCase();
  }
  let widthLabel = "58mm (32 cols)";
  if (cols === 48) {
    widthLabel = "80mm (48 cols)";
  }

  const builder = createByteBuilder();
  builder.init();
  builder.alignCenter();
  builder.bold(true);
  builder.pushLine(storeName);
  builder.pushLine("ESC/POS PRINTER TEST");
  builder.bold(false);
  builder.alignLeft();
  builder.pushLine(divider);
  builder.pushLine(formatTwoColumnLine("Paper Width", widthLabel, cols));
  builder.pushLine(formatTwoColumnLine("Status", "READY", cols));
  builder.pushLine(divider);
  builder.alignCenter();
  builder.pushLine("Connection verified.");
  builder.feedAndCut();

  return builder.build();
}
