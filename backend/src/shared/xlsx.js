import ExcelJS from "exceljs";

const DEFAULT_UNITS = [
  "Piece (pc)",
  "Can",
  "Bottle",
  "Pack",
  "Box",
  "Kilogram (kg)",
  "Gram (g)",
  "Liter (L)",
  "Milliliter (mL)",
  "Sachet",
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
  "Stick"
];

const COLUMN_DEFINITIONS = [
  { key: "product_name", header: "product_name", width: 34 },
  { key: "barcode", header: "barcode", width: 18 },
  { key: "category", header: "category", width: 22 },
  { key: "description", header: "description", width: 26 },
  { key: "image_url", header: "image_url", width: 32 },
  { key: "base_unit", header: "base_unit", width: 16 },
  { key: "cost_price", header: "cost_price", width: 14 },
  { key: "selling_price", header: "selling_price", width: 14 },
  { key: "current_stock", header: "current_stock", width: 14 },
  { key: "reorder_level", header: "reorder_level", width: 14 },
  { key: "allow_custom_amount", header: "allow_custom_amount", width: 20 },
  { key: "is_active", header: "is_active", width: 12 }
];

function extractCellText(cell) {
  if (cell.value === null || cell.value === undefined) {
    return "";
  }
  let cellStr = "";
  if (typeof cell.value === "object") {
    if (cell.value.text !== undefined) {
      cellStr = String(cell.value.text).trim();
    } else if (cell.value.result !== undefined) {
      cellStr = String(cell.value.result).trim();
    } else if (cell.value.richText && Array.isArray(cell.value.richText)) {
      cellStr = cell.value.richText
        .map(function readSegment(segment) {
          return segment.text || "";
        })
        .join("")
        .trim();
    } else {
      cellStr = String(cell.value).trim();
    }

    if (
      cell.value.hyperlink !== undefined &&
      !cellStr.startsWith("http://") &&
      !cellStr.startsWith("https://")
    ) {
      const linkStr = String(cell.value.hyperlink).trim();
      if (linkStr.startsWith("http://") || linkStr.startsWith("https://")) {
        cellStr = linkStr;
      }
    }
  } else {
    cellStr = String(cell.value).trim();
  }

  if (cellStr.startsWith("'")) {
    cellStr = cellStr.slice(1).trim();
  }
  return cellStr;
}

function findProductsWorksheet(workbook) {
  let worksheet = workbook.getWorksheet("Products");
  if (!worksheet) {
    worksheet = workbook.worksheets[0];
  }
  return worksheet;
}

function readWorksheetHeaders(worksheet) {
  const headerRow = worksheet.getRow(1);
  const headers = [];
  headerRow.eachCell({ includeEmpty: false }, function extractHeader(cell, colNumber) {
    let rawVal = cell.value;
    if (cell.text !== undefined) {
      rawVal = cell.text;
    }
    if (rawVal !== null && rawVal !== undefined) {
      let strVal = String(rawVal).trim();
      if (strVal.startsWith("'")) {
        strVal = strVal.slice(1).trim();
      }
      headers.push({
        colNumber: colNumber,
        originalKey: strVal,
        normKey: strVal.toLowerCase()
      });
    }
  });
  return headers;
}

function isUntouchedTemplateRow(row) {
  return !row["product_name"] && !row["barcode"] && !row["base_unit"];
}

function readWorksheetRows(worksheet, headers) {
  const rows = [];
  for (let r = 2; r <= worksheet.rowCount; r = r + 1) {
    const row = worksheet.getRow(r);
    let hasValue = false;
    const rowObj = {};

    for (let h = 0; h < headers.length; h = h + 1) {
      const header = headers[h];
      const cellStr = extractCellText(row.getCell(header.colNumber));
      if (cellStr.length > 0) {
        hasValue = true;
      }
      rowObj[header.normKey] = cellStr;
    }

    if (hasValue && !isUntouchedTemplateRow(rowObj)) {
      rows.push(rowObj);
    }
  }
  return rows;
}

export async function parseXlsx(buffer) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  const worksheet = findProductsWorksheet(workbook);
  if (!worksheet) {
    return { headers: [], rows: [], rowCount: 0 };
  }
  const headers = readWorksheetHeaders(worksheet);
  if (headers.length === 0) {
    return { headers: [], rows: [], rowCount: 0 };
  }
  const rows = readWorksheetRows(worksheet, headers);
  return {
    headers: headers.map(function getHeaderKey(h) {
      return h.originalKey;
    }),
    rows: rows,
    rowCount: rows.length
  };
}

function extractReferenceNames(items, fieldName) {
  const names = [];
  for (let i = 0; i < items.length; i = i + 1) {
    const item = items[i];
    let name = item[fieldName];
    if (typeof item === "string") {
      name = item;
    }
    if (name && name.trim().length > 0) {
      names.push(name.trim());
    }
  }
  return names;
}

function createProductsWorkbookBase(options) {
  const categories = (options && options.categories) || [];
  const units = (options && options.units) || DEFAULT_UNITS;

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "StoreFlow";
  workbook.created = new Date();

  const productsSheet = workbook.addWorksheet("Products", {
    views: [{ state: "frozen", ySplit: 1 }]
  });

  productsSheet.columns = COLUMN_DEFINITIONS.map(function mapColumn(col) {
    return {
      header: col.header,
      key: col.key,
      width: col.width
    };
  });

  const headerRow = productsSheet.getRow(1);
  headerRow.height = 26;
  headerRow.eachCell(function styleHeaderCell(cell) {
    cell.font = { name: "Arial", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF171717" }
    };
    cell.alignment = { vertical: "middle", horizontal: "center" };
    cell.border = {
      top: { style: "thin", color: { argb: "FF333333" } },
      left: { style: "thin", color: { argb: "FF333333" } },
      bottom: { style: "medium", color: { argb: "FF000000" } },
      right: { style: "thin", color: { argb: "FF333333" } }
    };
  });

  const refSheet = workbook.addWorksheet("ReferenceData");
  refSheet.state = "hidden";
  refSheet.getCell("A1").value = "Categories";
  refSheet.getCell("B1").value = "Units";

  const catNames = extractReferenceNames(categories, "category_name");
  for (let i = 0; i < catNames.length; i = i + 1) {
    refSheet.getCell("A" + String(i + 2)).value = catNames[i];
  }

  let unitNames = extractReferenceNames(units, "unit_name");
  if (unitNames.length === 0) {
    unitNames = DEFAULT_UNITS.slice();
  }
  for (let j = 0; j < unitNames.length; j = j + 1) {
    refSheet.getCell("B" + String(j + 2)).value = unitNames[j];
  }

  return {
    workbook: workbook,
    productsSheet: productsSheet,
    catNames: catNames,
    unitNames: unitNames
  };
}

function createListValidation(formula, allowBlank, errorTitle, errorMessage) {
  const validation = {
    type: "list",
    allowBlank: allowBlank,
    formulae: [formula]
  };
  if (errorTitle) {
    validation.showErrorMessage = true;
    validation.errorTitle = errorTitle;
    validation.error = errorMessage;
  }
  return validation;
}

function attachProductValidations(productsSheet, catCount, unitCount, maxRow, includeErrorMessages) {
  const catEndRow = Math.max(catCount + 1, 2);
  const unitEndRow = Math.max(unitCount + 1, 2);

  for (let r = 2; r <= maxRow; r = r + 1) {
    const rowRef = String(r);
    if (catCount > 0) {
      let catValidation;
      if (includeErrorMessages) {
        catValidation = createListValidation(
          "ReferenceData!$A$2:$A$" + String(catEndRow),
          true,
          "Invalid Category",
          "Please select a category from the dropdown or type a category name."
        );
      } else {
        catValidation = createListValidation(
          "ReferenceData!$A$2:$A$" + String(catEndRow),
          true
        );
      }
      productsSheet.getCell("C" + rowRef).dataValidation = catValidation;
    }

    let unitValidation;
    if (includeErrorMessages) {
      unitValidation = createListValidation(
        "ReferenceData!$B$2:$B$" + String(unitEndRow),
        false,
        "Invalid Unit",
        "Please select a valid base unit from the dropdown list."
      );
    } else {
      unitValidation = createListValidation(
        "ReferenceData!$B$2:$B$" + String(unitEndRow),
        false
      );
    }
    productsSheet.getCell("F" + rowRef).dataValidation = unitValidation;

    productsSheet.getCell("K" + rowRef).dataValidation =
      createListValidation('"true,false"', true);
    productsSheet.getCell("L" + rowRef).dataValidation =
      createListValidation('"true,false"', true);
  }
}

export async function generateProductXlsxTemplate(options) {
  const base = createProductsWorkbookBase(options);
  const maxRow = 1000;

  attachProductValidations(
    base.productsSheet,
    base.catNames.length,
    base.unitNames.length,
    maxRow,
    true
  );

  for (let r = 2; r <= maxRow; r = r + 1) {
    const rowRef = String(r);
    base.productsSheet.getCell("D" + rowRef).value = "";

    const costCell = base.productsSheet.getCell("G" + rowRef);
    costCell.value = 0;
    costCell.numFmt = "#,##0.00";

    const sellingCell = base.productsSheet.getCell("H" + rowRef);
    sellingCell.value = { formula: "ROUND(G" + rowRef + "*1.3, 2)", result: 0 };
    sellingCell.numFmt = "#,##0.00";

    const stockCell = base.productsSheet.getCell("I" + rowRef);
    stockCell.value = 5;
    stockCell.numFmt = "#,##0";

    const reorderCell = base.productsSheet.getCell("J" + rowRef);
    reorderCell.value = 5;
    reorderCell.numFmt = "#,##0";

    base.productsSheet.getCell("K" + rowRef).value = "false";
    base.productsSheet.getCell("L" + rowRef).value = "true";
  }

  return base.workbook.xlsx.writeBuffer();
}

export async function generateProductsXlsx(options) {
  const products = (options && options.products) || [];
  const categories = (options && options.categories) || [];
  const base = createProductsWorkbookBase(options);

  const categoryMap = new Map();
  for (let c = 0; c < categories.length; c = c + 1) {
    const cat = categories[c];
    categoryMap.set(cat.category_id, cat.category_name);
  }

  for (let p = 0; p < products.length; p = p + 1) {
    const prod = products[p];
    let catName = "";
    if (prod.category_id && categoryMap.has(prod.category_id)) {
      catName = categoryMap.get(prod.category_id);
    }

    const row = base.productsSheet.addRow({
      product_name: prod.product_name,
      barcode: prod.barcode || "",
      category: catName,
      description: prod.description || "",
      image_url: prod.image_url || "",
      base_unit: prod.base_unit,
      cost_price: prod.cost_price,
      selling_price: prod.selling_price,
      current_stock: prod.current_stock,
      reorder_level: prod.reorder_level,
      allow_custom_amount: Boolean(prod.allow_custom_amount),
      is_active: Boolean(prod.is_active)
    });

    row.getCell("G").numFmt = "#,##0.00";
    row.getCell("H").numFmt = "#,##0.00";
    row.getCell("I").numFmt = "#,##0";
    row.getCell("J").numFmt = "#,##0";
  }

  const maxRow = Math.max(products.length + 500, 1000);
  attachProductValidations(
    base.productsSheet,
    base.catNames.length,
    base.unitNames.length,
    maxRow,
    false
  );

  return base.workbook.xlsx.writeBuffer();
}
