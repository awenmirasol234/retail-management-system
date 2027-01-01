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

async function startTestServer() {
  const runtime = createApp({
    databasePath: ":memory:",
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

  const setup = await runtime.useCases.auth.setupInitialOwner({
    username: "owner",
    full_name: "Test Owner",
    pin: "123456"
  });
  const address = activeServer.address();
  return {
    baseUrl: "http://127.0.0.1:" + String(address.port),
    ownerToken: setup.token,
    runtime: runtime
  };
}

async function requestJson(baseUrl, method, routePath, token) {
  const options = {
    method: method,
    headers: {}
  };
  if (token) {
    options.headers.Authorization = "Bearer " + token;
  }
  const response = await fetch(baseUrl + routePath, options);
  const payload = await response.json();
  return {
    status: response.status,
    body: payload
  };
}

describe("Audit logs", function () {
  it("records API requests and lists them for the owner", async function () {
    const server = await startTestServer();

    const health = await requestJson(server.baseUrl, "GET", "/api/health");
    expect(health.status).toBe(200);

    const me = await requestJson(server.baseUrl, "GET", "/api/auth/me", server.ownerToken);
    expect(me.status).toBe(200);

    const missing = await requestJson(server.baseUrl, "GET", "/api/not-found", server.ownerToken);
    expect(missing.status).toBe(404);

    const auditResponse = await requestJson(
      server.baseUrl,
      "GET",
      "/api/audit-logs?limit=50",
      server.ownerToken
    );
    expect(auditResponse.status).toBe(200);
    expect(auditResponse.body.data.total).toBeGreaterThanOrEqual(3);

    const events = auditResponse.body.data.items;
    const healthEvent = events.find(function findHealth(event) {
      return event.path === "/api/health";
    });
    const meEvent = events.find(function findMe(event) {
      return event.path === "/api/auth/me";
    });
    const missingEvent = events.find(function findMissing(event) {
      return event.path === "/api/not-found";
    });

    expect(healthEvent.actor_username).toBeNull();
    expect(meEvent.actor_username).toBe("owner");
    expect(meEvent.actor_role).toBe("OWNER");
    expect(missingEvent.status_code).toBe(404);
  });

  it("restricts audit log access to owners and supports pagination", async function () {
    const server = await startTestServer();
    const cashier = await server.runtime.useCases.auth.createUser({
      username: "cashier",
      full_name: "Test Cashier",
      role: "CASHIER",
      pin: "123456"
    });
    const login = await server.runtime.useCases.auth.login({
      username: cashier.username,
      pin: "123456",
      clientKey: "audit-test"
    });

    const forbidden = await requestJson(
      server.baseUrl,
      "GET",
      "/api/audit-logs",
      login.token
    );
    expect(forbidden.status).toBe(403);

    const firstPage = await requestJson(
      server.baseUrl,
      "GET",
      "/api/audit-logs?limit=1&offset=0",
      server.ownerToken
    );
    expect(firstPage.status).toBe(200);
    expect(firstPage.body.data.items).toHaveLength(1);
    expect(firstPage.body.data.limit).toBe(1);
    expect(firstPage.body.data.offset).toBe(0);
    expect(firstPage.body.data.total).toBeGreaterThan(0);
  });
});
