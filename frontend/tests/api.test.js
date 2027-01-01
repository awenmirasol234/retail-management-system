import { afterEach, describe, expect, it, vi } from "vitest";
import { clearAuthToken, getAuthToken, resolveImageUrl, setAuthToken, subscribeToSessionExpiry } from "../src/api.js";
import * as api from "../src/api.js";

function stubFetchSuccess(data) {
  const fetchMock = vi.fn(function mockFetch() {
    return Promise.resolve({
      ok: true,
      json: function readJson() {
        return Promise.resolve({ data: data });
      }
    });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(function cleanup() {
  clearAuthToken();
  vi.unstubAllGlobals();
});

describe("api client", function () {
  it("returns response data and encodes path parameters", async function () {
    const fetchMock = stubFetchSuccess({ product_id: "p1" });

    const product = await api.lookupBarcode("ABC/123");
    expect(product).toEqual({ product_id: "p1" });
    expect(fetchMock.mock.calls[0][0]).toBe("/api/products/barcode/ABC%2F123");
    expect(fetchMock.mock.calls[0][1]).toEqual({ method: "GET", headers: {} });
  });

  it("adds limit and offset query params when listing products", async function () {
    const fetchMock = stubFetchSuccess([]);

    const products = await api.listProducts({ limit: 200, offset: 400 });
    expect(products).toEqual([]);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/products?limit=200&offset=400");

    await api.listProducts();
    expect(fetchMock.mock.calls[1][0]).toBe("/api/products");
  });

  it("lists audit logs with pagination", async function () {
    const fetchMock = stubFetchSuccess({ items: [], total: 0, limit: 25, offset: 25 });

    const result = await api.listAuditLogs({ limit: 25, offset: 25 });

    expect(result.total).toBe(0);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/audit-logs?limit=25&offset=25");
  });

  it("listAllProducts fetches every page until a partial page", async function () {
    const allItems = [{ id: 1 }, { id: 2 }, { id: 3 }];
    const fetchMock = vi.fn(function mockFetch(url) {
      const parsed = new URL(url, "http://localhost");
      const limit = Number(parsed.searchParams.get("limit"));
      const offset = Number(parsed.searchParams.get("offset"));
      return Promise.resolve({
        ok: true,
        json: function readJson() {
          return Promise.resolve({ data: allItems.slice(offset, offset + limit) });
        }
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const products = await api.listAllProducts({ pageSize: 2 });
    expect(products).toEqual(allItems);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/products?limit=2&offset=0");
    expect(fetchMock.mock.calls[1][0]).toBe("/api/products?limit=2&offset=2");
  });

  it("listAllProducts fetches one extra empty page on an exact multiple", async function () {
    const allItems = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }];
    const fetchMock = vi.fn(function mockFetch(url) {
      const parsed = new URL(url, "http://localhost");
      const limit = Number(parsed.searchParams.get("limit"));
      const offset = Number(parsed.searchParams.get("offset"));
      return Promise.resolve({
        ok: true,
        json: function readJson() {
          return Promise.resolve({ data: allItems.slice(offset, offset + limit) });
        }
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const products = await api.listAllProducts({ pageSize: 2 });
    expect(products).toEqual(allItems);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("listAllProducts returns null and stops fetching when shouldContinue is false", async function () {
    const fetchMock = stubFetchSuccess([{ id: 1 }, { id: 2 }]);

    const products = await api.listAllProducts({
      pageSize: 2,
      shouldContinue: function isCurrent() {
        return false;
      }
    });
    expect(products).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("listAllProducts rejects when a later page fails", async function () {
    let callCount = 0;
    const fetchMock = vi.fn(function mockFetch() {
      callCount = callCount + 1;
      if (callCount === 1) {
        return Promise.resolve({
          ok: true,
          json: function readJson() {
            return Promise.resolve({ data: [{ id: 1 }, { id: 2 }] });
          }
        });
      }
      return Promise.resolve({
        ok: false,
        json: function readJson() {
          return Promise.resolve({ error: { message: "Page failed" } });
        }
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(api.listAllProducts({ pageSize: 2 })).rejects.toThrow("Page failed");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("uses server error messages and a safe fallback", async function () {
    vi.stubGlobal(
      "fetch",
      vi.fn(function mockFetch() {
        return Promise.resolve({
          ok: false,
          json: function readJson() {
            return Promise.resolve({ error: { message: "Bad input" } });
          }
        });
      })
    );
    await expect(api.listProducts()).rejects.toThrow("Bad input");

    vi.stubGlobal(
      "fetch",
      vi.fn(function mockFetch() {
        return Promise.resolve({
          ok: false,
          json: function readJson() {
            return Promise.resolve({});
          }
        });
      })
    );
    await expect(api.listProducts()).rejects.toThrow("Request failed");
  });

  it("sends FormData without a JSON content type", async function () {
    const fetchMock = stubFetchSuccess({ uploaded: true });

    const response = await api.uploadProductImage("p1", new Blob(["image"]));

    expect(response).toEqual({ uploaded: true });
    const options = fetchMock.mock.calls[0][1];
    expect(options.method).toBe("POST");
    expect(options.headers).toEqual({});
    expect(options.body instanceof FormData).toBe(true);
  });

  it("builds list and report query strings", async function () {
    const fetchMock = stubFetchSuccess([]);

    await api.listSales(25);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/sales?limit=25");

    await api.getReportsSummary("2026-11-01", "2026-11-22");
    expect(fetchMock.mock.calls[1][0]).toBe(
      "/api/reports/summary?from=2026-11-01&to=2026-11-22"
    );

    await api.getTopProducts("2026-11-01", "2026-11-22", 5);
    expect(fetchMock.mock.calls[2][0]).toBe(
      "/api/reports/top-products?from=2026-11-01&to=2026-11-22&limit=5"
    );

    await api.listCustomers(" Ana ");
    const customerUrl = new URL(fetchMock.mock.calls[3][0], "http://localhost");
    expect(customerUrl.pathname).toBe("/api/customers");
    expect(customerUrl.searchParams.get("q")).toBe(" Ana ");

    await api.listCreditTransactions("cust 1", 10);
    const transactionUrl = new URL(fetchMock.mock.calls[4][0], "http://localhost");
    expect(transactionUrl.pathname).toBe("/api/customers/cust%201/transactions");
    expect(transactionUrl.searchParams.get("limit")).toBe("10");
  });

  it("resolves absolute and relative image URLs", function () {
    expect(resolveImageUrl(null)).toBeNull();
    expect(resolveImageUrl("")).toBeNull();
    expect(resolveImageUrl("https://example.com/photo.png")).toBe(
      "https://example.com/photo.png"
    );
    expect(resolveImageUrl("http://example.com/photo.png")).toBe(
      "http://example.com/photo.png"
    );
    expect(resolveImageUrl("/uploads/photo.png")).toBe("/uploads/photo.png");
  });

  it("attaches auth token when present and handles auth endpoints", async function () {
    clearAuthToken();
    expect(getAuthToken()).toBeNull();

    setAuthToken("test_token_123");
    expect(getAuthToken()).toBe("test_token_123");

    const fetchMock = stubFetchSuccess({ username: "owner" });
    const me = await api.getMe();
    expect(me).toEqual({ username: "owner" });

    const callHeaders = fetchMock.mock.calls[0][1].headers;
    expect(callHeaders.Authorization).toBe("Bearer test_token_123");

    await api.getAuthStatus();
    expect(fetchMock.mock.calls[1][0]).toBe("/api/auth/status");

    await api.setupInitialOwner({ username: "owner", pin: "1234" });
    expect(fetchMock.mock.calls[2][0]).toBe("/api/auth/setup");
    expect(fetchMock.mock.calls[2][1].method).toBe("POST");

    await api.login({ username: "owner", pin: "1234" });
    expect(fetchMock.mock.calls[3][0]).toBe("/api/auth/login");

    await api.logout();
    expect(fetchMock.mock.calls[4][0]).toBe("/api/auth/logout");

    await api.listUsers();
    expect(fetchMock.mock.calls[5][0]).toBe("/api/users");

    await api.createUser({ username: "cashier1", pin: "5678" });
    expect(fetchMock.mock.calls[6][0]).toBe("/api/users");
    expect(fetchMock.mock.calls[6][1].method).toBe("POST");

    await api.updateUser("u1", { is_active: false });
    expect(fetchMock.mock.calls[7][0]).toBe("/api/users/u1");
    expect(fetchMock.mock.calls[7][1].method).toBe("PATCH");

    await api.changePin({ current_pin: "1234", new_pin: "5678" });
    expect(fetchMock.mock.calls[8][0]).toBe("/api/auth/change-pin");
    expect(fetchMock.mock.calls[8][1].method).toBe("POST");

    clearAuthToken();
    expect(getAuthToken()).toBeNull();
  });

  it("calls cashier shifts endpoints with expected parameters", async function () {
    const fetchMock = stubFetchSuccess({ shift_id: "s1" });

    await api.openShift({ opening_cash: 1000, notes: "Morning" });
    expect(fetchMock.mock.calls[0][0]).toBe("/api/shifts/open");
    expect(fetchMock.mock.calls[0][1].method).toBe("POST");

    await api.getActiveShift("u1");
    expect(fetchMock.mock.calls[1][0]).toBe("/api/shifts/active?user_id=u1");

    await api.recordCashMovement("s1", { type: "CASH_IN", amount: 500, remarks: "Topup" });
    expect(fetchMock.mock.calls[2][0]).toBe("/api/shifts/s1/movements");
    expect(fetchMock.mock.calls[2][1].method).toBe("POST");

    await api.closeShift("s1", { actual_cash: 1500, notes: "Balanced" });
    expect(fetchMock.mock.calls[3][0]).toBe("/api/shifts/s1/close");
    expect(fetchMock.mock.calls[3][1].method).toBe("POST");
  });

  it("calls expense endpoints and builds expense filters", async function () {
    const fetchMock = stubFetchSuccess([]);

    await api.listExpenseCategories();
    expect(fetchMock.mock.calls[0][0]).toBe("/api/expenses/categories");

    await api.listExpenses({
      category: "MEALS",
      from_date: "2026-12-01",
      to_date: "2026-12-04",
      limit: 100
    });
    expect(fetchMock.mock.calls[1][0]).toBe(
      "/api/expenses?category=MEALS&from_date=2026-12-01&to_date=2026-12-04&limit=100"
    );

    await api.createExpense({ amount: 20, category: "MEALS" });
    expect(fetchMock.mock.calls[2][0]).toBe("/api/expenses");
    expect(fetchMock.mock.calls[2][1].method).toBe("POST");

    await api.updateExpense("expense 1", { amount: 25 });
    expect(fetchMock.mock.calls[3][0]).toBe("/api/expenses/expense%201");
    expect(fetchMock.mock.calls[3][1].method).toBe("PATCH");

    await api.deleteExpense("expense 1");
    expect(fetchMock.mock.calls[4][0]).toBe("/api/expenses/expense%201");
    expect(fetchMock.mock.calls[4][1].method).toBe("DELETE");
  });

  it("automatically clears stored auth token when receiving 401 Unauthorized", async function () {
    setAuthToken("stale_token_999");
    expect(getAuthToken()).toBe("stale_token_999");

    vi.stubGlobal(
      "fetch",
      vi.fn(function mockFetch() {
        return Promise.resolve({
          ok: false,
          status: 401,
          json: function readJson() {
            return Promise.resolve({
              error: { code: "UNAUTHORIZED", message: "Session expired" }
            });
          }
        });
      })
    );

    await expect(api.listProducts()).rejects.toThrow("Session expired");
    expect(getAuthToken()).toBeNull();
  });

  it("keeps a newer token when an older request returns 401", async function () {
    setAuthToken("old-token");
    let respond;
    vi.stubGlobal("fetch", function () {
      return new Promise(function (resolve) {
        respond = resolve;
      });
    });
    const listener = vi.fn();
    const unsubscribe = subscribeToSessionExpiry(listener);
    try {
      const request = api.listProducts();
      setAuthToken("new-token");
      respond(new Response(null, { status: 401 }));
      await expect(request).rejects.toThrow("Request failed");
      expect(getAuthToken()).toBe("new-token");
      expect(listener).not.toHaveBeenCalled();
    } finally {
      unsubscribe();
    }
  });

  it("notifies once when the current token expires during a backup download", async function () {
    setAuthToken("expired-token");
    vi.stubGlobal("fetch", async function () {
      return new Response(null, { status: 401 });
    });
    const listener = vi.fn();
    const unsubscribe = subscribeToSessionExpiry(listener);
    try {
      await expect(api.downloadBackup()).rejects.toThrow("Failed to download database backup");
      expect(getAuthToken()).toBeNull();
      expect(listener).toHaveBeenCalledTimes(1);
    } finally {
      unsubscribe();
    }
  });

  it("preserves the session when the current PIN is incorrect", async function () {
    setAuthToken("valid-token");
    vi.stubGlobal("fetch", async function () {
      return Response.json({ error: { message: "Current PIN is incorrect" } }, { status: 401 });
    });
    await expect(api.changePin({})).rejects.toThrow("Current PIN is incorrect");
    expect(getAuthToken()).toBe("valid-token");
  });

  it("streams NDJSON progress and complete events in importProductsFile", async function () {
    const encoder = new TextEncoder();
    const lines = [
      JSON.stringify({ type: "progress", stage: "reading", percent: 5, processed: 0, total: 0 }),
      JSON.stringify({ type: "progress", stage: "importing", percent: 65, processed: 1, total: 2 }),
      JSON.stringify({
        type: "complete",
        stage: "completed",
        percent: 100,
        processed: 2,
        total: 2,
        data: { imported_count: 2, created_count: 2, updated_count: 0 }
      })
    ].join("\n") + "\n";

    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode(lines.slice(0, 40)));
        controller.enqueue(encoder.encode(lines.slice(40)));
        controller.close();
      }
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async function () {
        return new Response(stream, {
          status: 200,
          headers: { "Content-Type": "application/x-ndjson; charset=utf-8" }
        });
      })
    );

    const updates = [];
    const result = await api.importProductsFile(
      new Blob(["csv"], { type: "text/csv" }),
      false,
      function (progress) {
        updates.push(progress);
      }
    );

    expect(result).toEqual({ imported_count: 2, created_count: 2, updated_count: 0 });
    expect(updates).toEqual([
      { type: "progress", stage: "reading", percent: 5, processed: 0, total: 0 },
      { type: "progress", stage: "importing", percent: 65, processed: 1, total: 2 },
      { stage: "completed", percent: 100, processed: 2, total: 2 }
    ]);
  });

  it("throws streamed error messages from importProductsFile", async function () {
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(
          encoder.encode(JSON.stringify({ type: "error", message: "Missing required column" }) + "\n")
        );
        controller.close();
      }
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async function () {
        return new Response(stream, {
          status: 200,
          headers: { "Content-Type": "application/x-ndjson; charset=utf-8" }
        });
      })
    );

    await expect(
      api.importProductsFile(new Blob(["bad"], { type: "text/csv" }), false, function () {})
    ).rejects.toThrow("Missing required column");
  });
});
