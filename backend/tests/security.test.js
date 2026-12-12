import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";

let activeServer = null;
let activeDatabase = null;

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

async function startSecurityTestServer(options) {
  const uploadsDir = path.join(os.tmpdir(), "store-mgmt-security-uploads");
  const config = Object.assign(
    {
      databasePath: ":memory:",
      uploadsDir: uploadsDir,
      features: { cashDrawer: true }
    },
    options
  );

  const runtime = createApp(config);
  activeDatabase = runtime.database;

  await new Promise(function listen(resolve) {
    activeServer = runtime.app.listen(0, "127.0.0.1", resolve);
  });

  const address = activeServer.address();
  return {
    baseUrl: "http://127.0.0.1:" + String(address.port),
    runtime: runtime
  };
}

async function requestJson(baseUrl, method, routePath, body, token, extraHeaders) {
  const options = {
    method: method,
    headers: {}
  };
  if (extraHeaders) {
    for (const headerName of Object.keys(extraHeaders)) {
      options.headers[headerName] = extraHeaders[headerName];
    }
  }
  if (body !== undefined) {
    options.headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(body);
  }
  if (token) {
    options.headers.Authorization = "Bearer " + token;
  }

  const response = await fetch(baseUrl + routePath, options);
  const payload = await response.json();
  return {
    status: response.status,
    headers: response.headers,
    body: payload
  };
}

describe("Security Features & Hardening", function () {
  it("requires authentication unconditionally", async function () {
    const server = await startSecurityTestServer();
    const response = await requestJson(server.baseUrl, "GET", "/api/sales");

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHORIZED");
  });

  it("includes security headers in HTTP responses", async function () {
    const server = await startSecurityTestServer();
    const res = await requestJson(server.baseUrl, "GET", "/api/health");

    expect(res.status).toBe(200);
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("x-frame-options")).toBe("DENY");
    expect(res.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(res.headers.get("cross-origin-opener-policy")).toBe("same-origin");
    expect(res.headers.get("content-security-policy")).toContain("default-src 'self'");
  });

  it("only allows configured cross-origin requests", async function () {
    const server = await startSecurityTestServer({
      corsOrigin: "https://pos.example"
    });

    const allowed = await fetch(server.baseUrl + "/api/health", {
      headers: { Origin: "https://pos.example" }
    });
    expect(allowed.status).toBe(200);
    expect(allowed.headers.get("access-control-allow-origin")).toBe("https://pos.example");

    const blocked = await fetch(server.baseUrl + "/api/health", {
      method: "OPTIONS",
      headers: {
        Origin: "https://other.example",
        "Access-Control-Request-Method": "GET"
      }
    });
    expect(blocked.status).toBe(403);
  });

  it("rejects unsafe configuration values", function () {
    expect(function () {
      createApp({
        databasePath: ":memory:",
        corsOrigin: "*"
      });
    }).toThrow("CORS_ORIGIN must list explicit origins");
  });

  it("handles first-time owner setup and rejects duplicate setup attempts", async function () {
    const server = await startSecurityTestServer();

    // Check status
    const statusBefore = await requestJson(server.baseUrl, "GET", "/api/auth/status");
    expect(statusBefore.status).toBe(200);
    expect(statusBefore.body.data.is_setup_required).toBe(true);

    // Initial setup
    const setupRes = await requestJson(server.baseUrl, "POST", "/api/auth/setup", {
      username: "owner",
      full_name: "Maria Santos",
      pin: "1234"
    });
    expect(setupRes.status).toBe(201);
    expect(setupRes.body.data.user.role).toBe("OWNER");
    expect(setupRes.body.data.token).toBeDefined();

    // Duplicate setup must fail
    const duplicateRes = await requestJson(server.baseUrl, "POST", "/api/auth/setup", {
      username: "owner2",
      full_name: "Second Owner",
      pin: "9999"
    });
    expect(duplicateRes.status).toBe(409);
    expect(duplicateRes.body.error.code).toBe("CONFLICT");
  });

  it("enforces brute-force rate limiting on login after consecutive failures", async function () {
    const server = await startSecurityTestServer();

    // Setup initial owner
    await requestJson(server.baseUrl, "POST", "/api/auth/setup", {
      username: "owner",
      full_name: "Maria Santos",
      pin: "1234"
    });

    // 5 invalid attempts
    for (let index = 0; index < 5; index = index + 1) {
      const failRes = await requestJson(server.baseUrl, "POST", "/api/auth/login", {
        username: "owner",
        pin: "0000"
      });
      expect(failRes.status).toBe(401);
      expect(failRes.body.error.code).toBe("UNAUTHORIZED");
    }

    // 6th attempt should be blocked by rate limiter
    const blockedRes = await requestJson(server.baseUrl, "POST", "/api/auth/login", {
      username: "Owner",
      pin: "1234"
    });
    expect(blockedRes.status).toBe(429);
    expect(blockedRes.body.error.code).toBe("TOO_MANY_REQUESTS");
  });

  it("enforces Role-Based Access Control (RBAC) across endpoints", async function () {
    const server = await startSecurityTestServer();

    // 1. Initial owner setup
    const setupRes = await requestJson(server.baseUrl, "POST", "/api/auth/setup", {
      username: "owner",
      full_name: "Maria Santos",
      pin: "1234"
    });
    const ownerToken = setupRes.body.data.token;

    // 2. Owner creates a Cashier account
    const createCashierRes = await requestJson(
      server.baseUrl,
      "POST",
      "/api/users",
      {
        username: "cashier1",
        full_name: "Juan Cashier",
        role: "CASHIER",
        pin: "5678"
      },
      ownerToken
    );
    expect(createCashierRes.status).toBe(201);

    // 3. Cashier logs in
    const cashierLogin = await requestJson(server.baseUrl, "POST", "/api/auth/login", {
      username: "cashier1",
      pin: "5678"
    });
    const cashierToken = cashierLogin.body.data.token;

    // 4. Unauthenticated request to protected reports endpoint -> 401
    const unauthReports = await requestJson(server.baseUrl, "GET", "/api/reports/summary");
    expect(unauthReports.status).toBe(401);
    expect(unauthReports.body.error.code).toBe("UNAUTHORIZED");

    // 5. Cashier request to reports endpoint -> 403 Forbidden
    const cashierReports = await requestJson(
      server.baseUrl,
      "GET",
      "/api/reports/summary",
      undefined,
      cashierToken
    );
    expect(cashierReports.status).toBe(403);
    expect(cashierReports.body.error.code).toBe("FORBIDDEN");

    // 6. Owner request to reports endpoint -> 200 OK
    const ownerReports = await requestJson(
      server.baseUrl,
      "GET",
      "/api/reports/summary",
      undefined,
      ownerToken
    );
    expect(ownerReports.status).toBe(200);

    // 7. Cashier attempting to create users -> 403 Forbidden
    const cashierCreateUser = await requestJson(
      server.baseUrl,
      "POST",
      "/api/users",
      {
        username: "cashier2",
        full_name: "Another",
        role: "CASHIER",
        pin: "1111"
      },
      cashierToken
    );
    expect(cashierCreateUser.status).toBe(403);

    // 8. Cashier accessing POS sales -> allowed
    const listSalesRes = await requestJson(
      server.baseUrl,
      "GET",
      "/api/sales",
      undefined,
      cashierToken
    );
    expect(listSalesRes.status).toBe(200);
    expect(Array.isArray(listSalesRes.body.data)).toBe(true);

    // 9. Logout invalidates session
    const logoutRes = await requestJson(
      server.baseUrl,
      "POST",
      "/api/auth/logout",
      {},
      cashierToken
    );
    expect(logoutRes.status).toBe(200);

    // After logout, accessing with old token returns 401
    const afterLogoutRes = await requestJson(
      server.baseUrl,
      "GET",
      "/api/auth/me",
      undefined,
      cashierToken
    );
    expect(afterLogoutRes.status).toBe(401);
  });

  it("hides cloud sync settings from cashiers", async function () {
    const server = await startSecurityTestServer();
    const setupRes = await requestJson(server.baseUrl, "POST", "/api/auth/setup", {
      username: "owner",
      full_name: "Maria Santos",
      pin: "1234"
    });
    const ownerToken = setupRes.body.data.token;

    const cashierCreate = await requestJson(
      server.baseUrl,
      "POST",
      "/api/users",
      { username: "cashier1", full_name: "Juan Cashier", role: "CASHIER", pin: "5678" },
      ownerToken
    );
    expect(cashierCreate.status).toBe(201);

    const cashierLogin = await requestJson(server.baseUrl, "POST", "/api/auth/login", {
      username: "cashier1",
      pin: "5678"
    });
    const cashierToken = cashierLogin.body.data.token;

    await requestJson(
      server.baseUrl,
      "PATCH",
      "/api/settings",
      { cloud_sync_url: "https://backup.example.com/upload" },
      ownerToken
    );

    const cashierSettings = await requestJson(server.baseUrl, "GET", "/api/settings", undefined, cashierToken);
    expect(cashierSettings.status).toBe(200);
    expect(cashierSettings.body.data.store_name).toBeDefined();
    expect(cashierSettings.body.data.cloud_sync_url).toBeUndefined();
    expect(cashierSettings.body.data.cloud_sync_last_at).toBeUndefined();

    const ownerSettings = await requestJson(server.baseUrl, "GET", "/api/settings", undefined, ownerToken);
    expect(ownerSettings.body.data.cloud_sync_url).toBe("https://backup.example.com/upload");
  });

  it("restricts product exports and inventory transactions to owner", async function () {
    const server = await startSecurityTestServer();
    const setupRes = await requestJson(server.baseUrl, "POST", "/api/auth/setup", {
      username: "owner",
      full_name: "Maria Santos",
      pin: "1234"
    });
    const ownerToken = setupRes.body.data.token;

    await requestJson(
      server.baseUrl,
      "POST",
      "/api/users",
      { username: "cashier1", full_name: "Juan Cashier", role: "CASHIER", pin: "5678" },
      ownerToken
    );
    const cashierLogin = await requestJson(server.baseUrl, "POST", "/api/auth/login", {
      username: "cashier1",
      pin: "5678"
    });
    const cashierToken = cashierLogin.body.data.token;

    const anonExport = await requestJson(server.baseUrl, "GET", "/api/products/export-csv");
    expect(anonExport.status).toBe(401);

    const cashierCsv = await requestJson(server.baseUrl, "GET", "/api/products/export-csv", undefined, cashierToken);
    expect(cashierCsv.status).toBe(403);

    const cashierXlsx = await requestJson(server.baseUrl, "GET", "/api/products/export-xlsx", undefined, cashierToken);
    expect(cashierXlsx.status).toBe(403);

    const cashierTransactions = await requestJson(
      server.baseUrl,
      "GET",
      "/api/products/missing-product/transactions",
      undefined,
      cashierToken
    );
    expect(cashierTransactions.status).toBe(403);

    const ownerCsv = await fetch(server.baseUrl + "/api/products/export-csv", {
      headers: { Authorization: "Bearer " + ownerToken }
    });
    expect(ownerCsv.status).toBe(200);

    const ownerTransactions = await requestJson(
      server.baseUrl,
      "GET",
      "/api/products/missing-product/transactions",
      undefined,
      ownerToken
    );
    expect(ownerTransactions.status).toBe(200);
  });

  it("requires the configured setup token for first-time setup", async function () {
    const server = await startSecurityTestServer({ setupToken: "test-setup-secret" });

    const missing = await requestJson(server.baseUrl, "POST", "/api/auth/setup", {
      username: "owner",
      full_name: "Maria Santos",
      pin: "1234"
    });
    expect(missing.status).toBe(403);

    const wrong = await requestJson(server.baseUrl, "POST", "/api/auth/setup", {
      username: "owner",
      full_name: "Maria Santos",
      pin: "1234",
      setup_token: "wrong"
    });
    expect(wrong.status).toBe(403);

    const correct = await requestJson(server.baseUrl, "POST", "/api/auth/setup", {
      username: "owner",
      full_name: "Maria Santos",
      pin: "1234",
      setup_token: "test-setup-secret"
    });
    expect(correct.status).toBe(201);
  });

  it("revokes all sessions on PIN change and owner PIN reset", async function () {
    const server = await startSecurityTestServer();
    const setupRes = await requestJson(server.baseUrl, "POST", "/api/auth/setup", {
      username: "owner",
      full_name: "Maria Santos",
      pin: "1234"
    });
    const ownerToken = setupRes.body.data.token;

    const cashierCreate = await requestJson(
      server.baseUrl,
      "POST",
      "/api/users",
      { username: "cashier1", full_name: "Juan Cashier", role: "CASHIER", pin: "5678" },
      ownerToken
    );
    const cashierId = cashierCreate.body.data.user_id;

    const loginA = await requestJson(server.baseUrl, "POST", "/api/auth/login", {
      username: "cashier1",
      pin: "5678"
    });
    const loginB = await requestJson(server.baseUrl, "POST", "/api/auth/login", {
      username: "cashier1",
      pin: "5678"
    });

    const changeRes = await requestJson(
      server.baseUrl,
      "POST",
      "/api/auth/change-pin",
      { current_pin: "5678", new_pin: "8765" },
      loginA.body.data.token
    );
    expect(changeRes.status).toBe(200);

    const otherSession = await requestJson(server.baseUrl, "GET", "/api/auth/me", undefined, loginB.body.data.token);
    expect(otherSession.status).toBe(401);

    const relogin = await requestJson(server.baseUrl, "POST", "/api/auth/login", {
      username: "cashier1",
      pin: "8765"
    });
    expect(relogin.status).toBe(200);

    const resetRes = await requestJson(
      server.baseUrl,
      "PATCH",
      "/api/users/" + cashierId,
      { pin: "9999" },
      ownerToken
    );
    expect(resetRes.status).toBe(200);

    const afterReset = await requestJson(server.baseUrl, "GET", "/api/auth/me", undefined, relogin.body.data.token);
    expect(afterReset.status).toBe(401);
  });

  it("rate limits login per client IP forwarded by the proxy", async function () {
    const server = await startSecurityTestServer();
    await requestJson(server.baseUrl, "POST", "/api/auth/setup", {
      username: "owner",
      full_name: "Maria Santos",
      pin: "1234"
    });

    for (let index = 0; index < 5; index = index + 1) {
      const failRes = await requestJson(
        server.baseUrl,
        "POST",
        "/api/auth/login",
        { username: "owner", pin: "0000" },
        undefined,
        { "X-Forwarded-For": "198.51.100.10" }
      );
      expect(failRes.status).toBe(401);
    }

    const otherIp = await requestJson(
      server.baseUrl,
      "POST",
      "/api/auth/login",
      { username: "owner", pin: "1234" },
      undefined,
      { "X-Forwarded-For": "198.51.100.11" }
    );
    expect(otherIp.status).toBe(200);
  });
});
