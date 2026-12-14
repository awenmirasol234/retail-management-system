import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import sharp from "sharp";
import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";

let activeServer = null;
let activeDatabase = null;
let ownerToken = null;

afterEach(async function teardown() {
  if (activeServer) {
    await new Promise(function closeServer(resolve) {
      activeServer.close(resolve);
    });
    activeServer = null;
  }
  if (activeDatabase) {
    activeDatabase.close();
    activeDatabase = null;
  }
});

async function startTestServer(serverOptions) {
  const options = serverOptions || {};
  const uploadsDir = options.uploadsDir || path.join(os.tmpdir(), "store-mgmt-test-uploads");
    const runtime = createApp({
      databasePath: ":memory:",
      uploadsDir: uploadsDir,
      fetch: options.fetch,
      dnsLookup: options.dnsLookup,
      features: { cashDrawer: options.cashDrawerEnabled !== false },
    clock: {
      nowIso() {
        return "2026-11-20T02:00:00.000Z";
      },
      todayManilaCompact() {
        return "20261120";
      },
      todayManilaIsoDate() {
        return "2026-11-20";
      }
    }
  });
  activeDatabase = runtime.database;

  await new Promise(function listen(resolve) {
    activeServer = runtime.app.listen(0, "127.0.0.1", resolve);
  });

  const setupResult = await runtime.useCases.auth.setupInitialOwner({
    username: "owner",
    full_name: "Test Owner",
    pin: "123456"
  });
  ownerToken = setupResult.token;

  const address = activeServer.address();
  return "http://127.0.0.1:" + String(address.port);
}

async function requestJson(baseUrl, method, routePath, body) {
  const options = {
    method: method,
    headers: { Authorization: "Bearer " + ownerToken }
  };
  if (body !== undefined) {
    options.headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(body);
  }
  const response = await fetch(baseUrl + routePath, options);
  const payload = await response.json();
  return {
    status: response.status,
    body: payload
  };
}

describe("Express REST API routes", function () {
  it("handles products, selling options, barcode lookup, stock-in, sales, returns, and soft delete", async function () {
    const baseUrl = await startTestServer({ cashDrawerEnabled: false });

    const health = await requestJson(baseUrl, "GET", "/api/health");
    expect(health.status).toBe(200);
    expect(health.body.data.status).toBe("ok");

    const unitsRes = await requestJson(baseUrl, "GET", "/api/units");
    expect(unitsRes.status).toBe(200);
    expect(Array.isArray(unitsRes.body.data)).toBe(true);

    // Create product
    const createRes = await requestJson(baseUrl, "POST", "/api/products", {
      product_name: "Instant Noodles",
      barcode: "480111",
      base_unit: "piece",
      current_stock: 10,
      cost_price: 10,
      selling_price: 15,
      reorder_level: 12
    });
    expect(createRes.status).toBe(201);
    const productId = createRes.body.data.product_id;

    // Add pack option with its own barcode
    const optionRes = await requestJson(
      baseUrl,
      "POST",
      "/api/products/" + productId + "/options",
      {
        option_name: "1 Pack (5 pcs)",
        barcode: "480111-PACK",
        quantity: 5,
        price: 70
      }
    );
    expect(optionRes.status).toBe(201);
    const optionId = optionRes.body.data.option_id;

    // Barcode lookup matches option directly
    const barcodeRes = await requestJson(baseUrl, "GET", "/api/products/barcode/480111-PACK");
    expect(barcodeRes.status).toBe(200);
    expect(barcodeRes.body.data.match_type).toBe("OPTION");
    expect(barcodeRes.body.data.option.option_id).toBe(optionId);

    // Low-stock alert (10 <= 12)
    const lowStockRes = await requestJson(baseUrl, "GET", "/api/products/low-stock");
    expect(lowStockRes.status).toBe(200);
    expect(lowStockRes.body.data.length).toBe(1);

    // Bulk stock-in: 2 packs = +10 pieces -> stock becomes 20
    const stockInRes = await requestJson(baseUrl, "POST", "/api/inventory/stock-in", {
      product_id: productId,
      option_id: optionId,
      quantity: 2,
      unit_cost: 11,
      created_by: "owner-1"
    });
    expect(stockInRes.status).toBe(201);
    expect(stockInRes.body.data.product.current_stock).toBe(20);
    expect(stockInRes.body.data.product.cost_price).toBe(11);

    // Process CASH sale of 1 pack (₱70, paid ₱100 -> change ₱30, stock -> 15)
    const saleRes = await requestJson(baseUrl, "POST", "/api/sales", {
      items: [{ product_id: productId, option_id: optionId, quantity: 1 }],
      payment_method: "CASH",
      amount_paid: 100,
      created_by: "cashier-1"
    });
    expect(saleRes.status).toBe(201);
    expect(saleRes.body.data.sale.receipt_number).toBe("20261120-0001");
    expect(saleRes.body.data.sale.change_amount).toBe(30);

    const saleId = saleRes.body.data.sale.sale_id;
    const saleItemId = saleRes.body.data.items[0].sale_item_id;

    // Process return of 1 pack (restores stock -> 20)
    const returnRes = await requestJson(baseUrl, "POST", "/api/sales/" + saleId + "/returns", {
      items: [{ sale_item_id: saleItemId, quantity: 1 }],
      remarks: "Damaged seal",
      created_by: "cashier-1"
    });
    expect(returnRes.status).toBe(201);
    expect(returnRes.body.data.return_record.cash_refund_amount).toBe(70);

    const reportsRes = await requestJson(
      baseUrl,
      "GET",
      "/api/reports/summary?from=2026-11-20&to=2026-11-20"
    );
    expect(reportsRes.status).toBe(200);
    expect(reportsRes.body.data.sale_count).toBe(1);

    // Soft-delete product
    const deleteRes = await requestJson(baseUrl, "DELETE", "/api/products/" + productId);
    expect(deleteRes.status).toBe(200);
    expect(deleteRes.body.data.deleted_at).not.toBeNull();

    // Soft-deleted product is excluded from list
    const listRes = await requestJson(baseUrl, "GET", "/api/products");
    expect(listRes.body.data.length).toBe(0);

    // Customer creation and credit management
    const createCustomerRes = await requestJson(baseUrl, "POST", "/api/customers", {
      full_name: "Aling Marites",
      phone: "09170001122",
      credit_limit: 1000
    });
    expect(createCustomerRes.status).toBe(201);
    const customerId = createCustomerRes.body.data.customer_id;
    expect(createCustomerRes.body.data.current_balance).toBe(0);

    const getCustomerRes = await requestJson(baseUrl, "GET", "/api/customers/" + customerId);
    expect(getCustomerRes.status).toBe(200);
    expect(getCustomerRes.body.data.full_name).toBe("Aling Marites");

    const searchCustomerRes = await requestJson(baseUrl, "GET", "/api/customers?q=marites");
    expect(searchCustomerRes.status).toBe(200);
    expect(searchCustomerRes.body.data.length).toBe(1);

    const updateCustomerRes = await requestJson(baseUrl, "PATCH", "/api/customers/" + customerId, {
      credit_limit: 2000
    });
    expect(updateCustomerRes.status).toBe(200);
    expect(updateCustomerRes.body.data.credit_limit).toBe(2000);
  });

  it("paginates GET /api/products with limit and offset, and rejects invalid paging values", async function () {
    const baseUrl = await startTestServer({ cashDrawerEnabled: false });

    // Create products out of name order to prove results are ordered by product_name.
    const namesToCreate = ["Pag Product C", "Pag Product A", "Pag Product B"];
    for (let index = 0; index < namesToCreate.length; index = index + 1) {
      const created = await requestJson(baseUrl, "POST", "/api/products", {
        product_name: namesToCreate[index],
        barcode: "PAG-" + String(index),
        base_unit: "piece",
        current_stock: 1,
        cost_price: 1,
        selling_price: 2,
        reorder_level: 0
      });
      expect(created.status).toBe(201);
    }

    function productNames(products) {
      const names = [];
      for (let index = 0; index < products.length; index = index + 1) {
        names.push(products[index].product_name);
      }
      return names;
    }

    const allRes = await requestJson(baseUrl, "GET", "/api/products");
    expect(allRes.status).toBe(200);
    expect(productNames(allRes.body.data)).toEqual(["Pag Product A", "Pag Product B", "Pag Product C"]);

    const firstPage = await requestJson(baseUrl, "GET", "/api/products?limit=2&offset=0");
    expect(firstPage.status).toBe(200);
    expect(productNames(firstPage.body.data)).toEqual(["Pag Product A", "Pag Product B"]);

    const secondPage = await requestJson(baseUrl, "GET", "/api/products?limit=2&offset=2");
    expect(secondPage.status).toBe(200);
    expect(productNames(secondPage.body.data)).toEqual(["Pag Product C"]);

    const offsetOnly = await requestJson(baseUrl, "GET", "/api/products?offset=2");
    expect(offsetOnly.status).toBe(200);
    expect(productNames(offsetOnly.body.data)).toEqual(["Pag Product C"]);

    const invalidLimit = await requestJson(baseUrl, "GET", "/api/products?limit=0");
    expect(invalidLimit.status).toBe(400);
    expect(invalidLimit.body.error.code).toBe("VALIDATION_ERROR");

    const invalidOffset = await requestJson(baseUrl, "GET", "/api/products?offset=-1");
    expect(invalidOffset.status).toBe(400);
    expect(invalidOffset.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("returns consistent JSON error envelope for validation and not-found errors", async function () {
    const baseUrl = await startTestServer();

    const missing = await requestJson(baseUrl, "GET", "/api/products/does-not-exist");
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe("NOT_FOUND");

    const invalid = await requestJson(baseUrl, "POST", "/api/products", {
      product_name: "",
      base_unit: "piece",
      selling_price: -5
    });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("rejects malformed request bodies, repeated query values, and invalid offsets at the HTTP boundary", async function () {
    const baseUrl = await startTestServer();

    const arrayBody = await requestJson(baseUrl, "POST", "/api/products", []);
    expect(arrayBody.status).toBe(400);
    expect(arrayBody.body.error.code).toBe("VALIDATION_ERROR");
    expect(arrayBody.body.error.message).toContain("JSON object");

    const missingBody = await requestJson(baseUrl, "POST", "/api/sales");
    expect(missingBody.status).toBe(400);
    expect(missingBody.body.error.code).toBe("VALIDATION_ERROR");

    const repeatedQuery = await requestJson(baseUrl, "GET", "/api/customers?q=one&q=two");
    expect(repeatedQuery.status).toBe(400);
    expect(repeatedQuery.body.error.code).toBe("VALIDATION_ERROR");

    const invalidOffset = await requestJson(baseUrl, "GET", "/api/shifts?offset=-1");
    expect(invalidOffset.status).toBe(400);
    expect(invalidOffset.body.error.code).toBe("VALIDATION_ERROR");

    const invalidStatus = await requestJson(baseUrl, "GET", "/api/shifts?status=UNKNOWN");
    expect(invalidStatus.status).toBe(400);
    expect(invalidStatus.body.error.code).toBe("VALIDATION_ERROR");

    const malformedResponse = await fetch(baseUrl + "/api/products", {
      method: "POST",
      headers: { Authorization: "Bearer " + ownerToken, "Content-Type": "application/json" },
      body: '{"product_name":'
    });
    const malformedBody = await malformedResponse.json();
    expect(malformedResponse.status).toBe(400);
    expect(malformedBody.error.code).toBe("VALIDATION_ERROR");
  });

  it("processes POS CREDIT sales through REST API, updates customer balances, and rejects limit violations", async function () {
    const baseUrl = await startTestServer({ cashDrawerEnabled: false });

    // 1. Create a product
    const productRes = await requestJson(baseUrl, "POST", "/api/products", {
      product_name: "Cooking Oil 1L",
      base_unit: "bottle",
      current_stock: 50,
      cost_price: 60,
      selling_price: 100,
      reorder_level: 5
    });
    expect(productRes.status).toBe(201);
    const productId = productRes.body.data.product_id;

    // 2. Register a customer with 300.00 credit limit
    const customerRes = await requestJson(baseUrl, "POST", "/api/customers", {
      full_name: "Mang Kepweng",
      phone: "09171239876",
      credit_limit: 300
    });
    expect(customerRes.status).toBe(201);
    const customerId = customerRes.body.data.customer_id;
    expect(customerRes.body.data.current_balance).toBe(0);

    // 3. POS Credit Sale: 2 bottles = 200.00
    const creditSaleRes = await requestJson(baseUrl, "POST", "/api/sales", {
      items: [{ product_id: productId, quantity: 2 }],
      payment_method: "CREDIT",
      customer_id: customerId,
      created_by: "cashier"
    });
    expect(creditSaleRes.status).toBe(201);
    expect(creditSaleRes.body.data.sale.payment_method).toBe("CREDIT");
    expect(creditSaleRes.body.data.sale.credit_amount).toBe(200);
    expect(creditSaleRes.body.data.sale.cash_amount).toBe(0);
    expect(creditSaleRes.body.data.sale.amount_paid).toBe(0);

    // Customer balance updated to 200.00
    const customerAfterCredit = await requestJson(baseUrl, "GET", "/api/customers/" + customerId);
    expect(customerAfterCredit.status).toBe(200);
    expect(customerAfterCredit.body.data.current_balance).toBe(200);

    // Customer credit ledger contains CHARGE transaction
    const txRes = await requestJson(baseUrl, "GET", "/api/customers/" + customerId + "/transactions");
    expect(txRes.status).toBe(200);
    expect(txRes.body.data.length).toBe(1);
    expect(txRes.body.data[0].type).toBe("CHARGE");
    expect(txRes.body.data[0].amount).toBe(200);

    // 4. Attempt Credit Sale exceeding limit: 2 bottles (200.00) -> 200 + 200 = 400 > 300 limit
    const overLimitRes = await requestJson(baseUrl, "POST", "/api/sales", {
      items: [{ product_id: productId, quantity: 2 }],
      payment_method: "CREDIT",
      customer_id: customerId,
      created_by: "cashier"
    });
    expect(overLimitRes.status).toBe(400);
    expect(overLimitRes.body.error.code).toBe("VALIDATION_ERROR");
    expect(overLimitRes.body.error.message).toContain("credit_limit");

    // 5. Record Payment of 150.00
    const paymentRes = await requestJson(baseUrl, "POST", "/api/customers/" + customerId + "/payments", {
      amount: 150,
      payment_method: "CASH",
      created_by: "cashier"
    });
    expect(paymentRes.status).toBe(201);
    expect(paymentRes.body.data.customer.current_balance).toBe(50);

    // 6. Retry Credit Sale of 100.00 -> now succeeds because 50 + 100 = 150 <= 300 limit
    const retryCreditRes = await requestJson(baseUrl, "POST", "/api/sales", {
      items: [{ product_id: productId, quantity: 1 }],
      payment_method: "CREDIT",
      customer_id: customerId,
      created_by: "cashier"
    });
    expect(retryCreditRes.status).toBe(201);
    expect(retryCreditRes.body.data.sale.credit_amount).toBe(100);

    const finalCustomer = await requestJson(baseUrl, "GET", "/api/customers/" + customerId);
    expect(finalCustomer.body.data.current_balance).toBe(150);
  });

  it("downloads image from URL, validates SSRF and file constraints, and stores locally", async function () {
    const sourcePng = await sharp({
      create: { width: 1200, height: 600, channels: 4, background: "#33775580" }
    }).png().toBuffer();
    const mockFetch = async function (url) {
      if (url.includes("redirect-private")) {
        return {
          ok: false,
          status: 302,
          headers: new Headers({ location: "http://127.0.0.1/internal.png" })
        };
      }
      if (url.includes("oversized")) {
        return new Response(Buffer.alloc(2 * 1024 * 1024 + 1));
      }
      if (url.includes("wrong-signature")) {
        return {
          ok: true,
          status: 200,
          headers: new Headers({ "content-type": "image/png" }),
          arrayBuffer: async function () {
            return Buffer.from("<html>not an image</html>");
          }
        };
      }
      if (url.includes("fail-404")) {
        return { ok: false, status: 404 };
      }
      if (url.includes("not-image")) {
        return {
          ok: true,
          status: 200,
          headers: new Headers({ "content-type": "text/html" }),
          arrayBuffer: async function () {
            return Buffer.from("<html>not an image</html>");
          }
        };
      }
      return {
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "image/png" }),
        arrayBuffer: async function () {
          return sourcePng;
        }
      };
    };

    const uploadsDir = fs.mkdtempSync(path.join(os.tmpdir(), "store-mgmt-image-test-"));
    const baseUrl = await startTestServer({
      fetch: mockFetch,
      dnsLookup: async function lookupPublicHost() {
        return [{ address: "93.184.216.34", family: 4 }];
      },
      uploadsDir: uploadsDir
    });

    const createRes = await requestJson(baseUrl, "POST", "/api/products", {
      product_name: "Coffee Drink",
      base_unit: "can",
      current_stock: 5,
      cost_price: 20,
      selling_price: 30
    });
    expect(createRes.status).toBe(201);
    const productId = createRes.body.data.product_id;

    const loopbackRes = await requestJson(baseUrl, "POST", "/api/products/" + productId + "/image-url", {
      url: "http://localhost:8080/image.png"
    });
    expect(loopbackRes.status).toBe(400);
    expect(loopbackRes.body.error.message).toContain("loopback");

    const privateIpRes = await requestJson(baseUrl, "POST", "/api/products/" + productId + "/image-url", {
      url: "http://192.168.1.100/image.png"
    });
    expect(privateIpRes.status).toBe(400);
    expect(privateIpRes.body.error.message).toContain("Private");

    const notImageRes = await requestJson(baseUrl, "POST", "/api/products/" + productId + "/image-url", {
      url: "https://example.com/not-image.html"
    });
    expect(notImageRes.status).toBe(400);
    expect(notImageRes.body.error.message).toContain("supported image format");

    const notFoundRes = await requestJson(baseUrl, "POST", "/api/products/" + productId + "/image-url", {
      url: "https://example.com/fail-404.png"
    });
    expect(notFoundRes.status).toBe(400);
    expect(notFoundRes.body.error.message).toContain("Failed to download");

    const redirectRes = await requestJson(
      baseUrl,
      "POST",
      "/api/products/" + productId + "/image-url",
      { url: "https://example.com/redirect-private.png" }
    );
    expect(redirectRes.status).toBe(400);
    expect(redirectRes.body.error.message).toContain("Private");

    const wrongSignatureRes = await requestJson(
      baseUrl,
      "POST",
      "/api/products/" + productId + "/image-url",
      { url: "https://example.com/wrong-signature.png" }
    );
    expect(wrongSignatureRes.status).toBe(400);
    expect(wrongSignatureRes.body.error.message).toContain("supported image format");

    const successRes = await requestJson(baseUrl, "POST", "/api/products/" + productId + "/image-url", {
      url: "https://example.com/valid-image.png"
    });
    expect(successRes.status).toBe(200);
    expect(successRes.body.data.image_url).toMatch(
      /^\/uploads\/products\/[a-zA-Z0-9_-]+-[0-9a-f-]{36}\.webp$/
    );

    const storedResponse = await fetch(baseUrl + successRes.body.data.image_url);
    const stored = Buffer.from(await storedResponse.arrayBuffer());
    expect(await sharp(stored).metadata()).toMatchObject({
      format: "webp", width: 800, height: 400, hasAlpha: true
    });
    expect(stored.length).toBeLessThan(sourcePng.length);

    const oversizedDownload = await requestJson(baseUrl, "POST", "/api/products/" + productId + "/image-url", {
      url: "https://example.com/oversized.png"
    });
    expect(oversizedDownload.status).toBe(400);

    const invalidUploadBody = new FormData();
    invalidUploadBody.append(
      "image",
      new Blob([sourcePng.subarray(0, 20)], { type: "image/png" }),
      "fake.png"
    );
    const invalidUploadResponse = await fetch(
      baseUrl + "/api/products/" + productId + "/image",
      {
        method: "POST",
        headers: { Authorization: "Bearer " + ownerToken },
        body: invalidUploadBody
      }
    );
    const invalidUploadPayload = await invalidUploadResponse.json();
    expect(invalidUploadResponse.status).toBe(400);
    expect(invalidUploadPayload.error.message).toContain("supported image format");

    const productRes = await requestJson(baseUrl, "GET", "/api/products/" + productId);
    expect(productRes.body.data.image_url).toBe(successRes.body.data.image_url);

    const smallJpeg = await sharp({
      create: { width: 32, height: 16, channels: 3, background: "blue" }
    }).jpeg().withMetadata({ orientation: 6 }).toBuffer();
    const inputLimit = 2 * 1024 * 1024;
    const paddedJpeg = Buffer.alloc(inputLimit);
    smallJpeg.copy(paddedJpeg);
    const uploadBody = new FormData();
    uploadBody.append("image", new Blob([paddedJpeg], { type: "image/jpeg" }), "camera.jpg");
    const uploadResponse = await fetch(baseUrl + "/api/products/" + productId + "/image", {
      method: "POST", headers: { Authorization: "Bearer " + ownerToken }, body: uploadBody
    });
    expect(uploadResponse.status).toBe(200);
    const uploadPayload = await uploadResponse.json();
    const jpegPath = path.join(uploadsDir, "products", path.basename(uploadPayload.data.image_url));
    const thumbnail = await sharp(jpegPath).metadata();
    expect(thumbnail).toMatchObject({ format: "webp", width: 16, height: 32 });
    expect(thumbnail.exif).toBeUndefined();

    uploadBody.set("image", new Blob([paddedJpeg, "x"], { type: "image/jpeg" }), "oversized.jpg");
    const oversizedUpload = await fetch(baseUrl + "/api/products/" + productId + "/image", {
      method: "POST", headers: { Authorization: "Bearer " + ownerToken }, body: uploadBody
    });
    expect(oversizedUpload.status).toBe(400);

    const productFilesBeforeFailure = fs.readdirSync(path.join(uploadsDir, "products"));
    const missingProductImage = await requestJson(
      baseUrl,
      "POST",
      "/api/products/missing-product/image-url",
      { url: "https://example.com/valid-image.png" }
    );
    expect(missingProductImage.status).toBe(404);
    const productFilesAfterFailure = fs.readdirSync(path.join(uploadsDir, "products"));
    expect(productFilesAfterFailure).toEqual(productFilesBeforeFailure);

    const importForm = new FormData();
    const csvContent = [
      "product_name,base_unit,selling_price,image_url",
      "Imported Valid Img,Piece (pc),25,https://example.com/valid-image.png",
      "Imported Broken Img,Piece (pc),30,https://example.com/fail-404.png"
    ].join("\n");
    importForm.append("file", new Blob([csvContent], { type: "text/csv" }), "import.csv");

    const importRes = await fetch(baseUrl + "/api/products/import", {
      method: "POST",
      headers: { Authorization: "Bearer " + ownerToken },
      body: importForm
    });
    const importPayload = await importRes.json();
    expect(importRes.status).toBe(201);
    expect(importPayload.data.imported_count).toBe(2);

    const validImported = importPayload.data.products.find(function (p) {
      return p.product_name === "Imported Valid Img";
    });
    const brokenImported = importPayload.data.products.find(function (p) {
      return p.product_name === "Imported Broken Img";
    });
    expect(validImported.image_url).toMatch(/^\/uploads\/products\/[a-zA-Z0-9_-]+-[0-9a-f-]{36}\.webp$/);
    const importedPath = path.join(uploadsDir, "products", path.basename(validImported.image_url));
    expect(await sharp(importedPath).metadata()).toMatchObject({ format: "webp", width: 800, height: 400 });
    expect(brokenImported.image_url).toBe("https://example.com/fail-404.png");
    expect(importPayload.data.image_warnings).toEqual([
      {
        product_id: brokenImported.product_id,
        message: "Product image could not be downloaded"
      }
    ]);
  });

  it("streams NDJSON progress and completion events when Accept is application/x-ndjson", async function () {
    const baseUrl = await startTestServer();
    const importForm = new FormData();
    const csvContent = [
      "product_name,base_unit,selling_price",
      "Streamed Item 1,Piece (pc),15",
      "Streamed Item 2,Piece (pc),25"
    ].join("\n");
    importForm.append("file", new Blob([csvContent], { type: "text/csv" }), "stream.csv");

    const response = await fetch(baseUrl + "/api/products/import", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + ownerToken,
        Accept: "application/x-ndjson"
      },
      body: importForm
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/x-ndjson");

    const text = await response.text();
    const events = text
      .trim()
      .split("\n")
      .map(function (line) {
        return JSON.parse(line);
      });

    const stages = events
      .filter(function (e) {
        return e.type === "progress";
      })
      .map(function (e) {
        return e.stage;
      });
    expect(stages).toContain("reading");
    expect(stages).toContain("validating");
    expect(stages).toContain("importing");

    const completeEvent = events[events.length - 1];
    expect(completeEvent.type).toBe("complete");
    expect(completeEvent.stage).toBe("completed");
    expect(completeEvent.percent).toBe(100);
    expect(completeEvent.processed).toBe(2);
    expect(completeEvent.total).toBe(2);
    expect(completeEvent.data.imported_count).toBe(2);
  });

  it("streams an NDJSON error event when CSV validation fails", async function () {
    const baseUrl = await startTestServer();
    const badForm = new FormData();
    badForm.append("file", new Blob(["wrong_col\nvalue"], { type: "text/csv" }), "bad.csv");

    const response = await fetch(baseUrl + "/api/products/import", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + ownerToken,
        Accept: "application/x-ndjson"
      },
      body: badForm
    });
    expect(response.status).toBe(200);
    const text = await response.text();
    const events = text
      .trim()
      .split("\n")
      .map(function (line) {
        return JSON.parse(line);
      });
    const lastEvent = events[events.length - 1];
    expect(lastEvent.type).toBe("error");
    expect(lastEvent.message).toContain("Missing required CSV column");
  });
});
