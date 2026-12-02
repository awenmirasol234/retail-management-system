import express from "express";
import { afterEach, describe, expect, it } from "vitest";
import { createScannerRelay } from "../src/scanner/relay.js";
import { createScannerRouter } from "../src/scanner/routes.js";

let activeServer = null;

afterEach(async function closeServer() {
  if (activeServer) {
    await new Promise(function close(resolve) {
      activeServer.close(resolve);
    });
    activeServer = null;
  }
});

describe("scanner relay routes", function () {
  it("pairs a phone, relays a scan, and disconnects the phone credential", async function () {
    const app = express();
    app.use(express.json());
    app.use(function authenticateTestUser(request, response, next) {
      request.user = { user_id: "cashier-1" };
      next();
    });
    app.use("/api/scanner", createScannerRouter(createScannerRelay()));
    app.use(function handleTestErrors(error, request, response, next) {
      response.status(error.statusCode || 500).json({
        error: { code: error.code || "INTERNAL_ERROR", message: error.message }
      });
    });

    await new Promise(function startServer(resolve) {
      activeServer = app.listen(0, "127.0.0.1", resolve);
    });
    const address = activeServer.address();
    const baseUrl = "http://127.0.0.1:" + String(address.port);

    async function requestJson(method, path, body, scannerToken) {
      const headers = {};
      if (body !== undefined) {
        headers["Content-Type"] = "application/json";
      }
      if (scannerToken) {
        headers.Authorization = "Scanner " + scannerToken;
      }
      const response = await fetch(baseUrl + path, {
        method: method,
        headers: headers,
        body: body === undefined ? undefined : JSON.stringify(body)
      });
      return { status: response.status, body: await response.json() };
    }

    const created = await requestJson("POST", "/api/scanner/sessions", {});
    const sessionId = created.body.data.session_id;
    const paired = await requestJson("POST", "/api/scanner/pair", {
      pairing_code: created.body.data.pairing_code
    });
    const scannerToken = paired.body.data.scanner_token;

    const submitted = await requestJson(
      "POST",
      "/api/scanner/sessions/" + sessionId + "/scans",
      { barcode: "480111" },
      scannerToken
    );
    expect(submitted.status).toBe(202);

    const scans = await requestJson("GET", "/api/scanner/sessions/" + sessionId + "/scans");
    expect(scans.body.data[0].barcode).toBe("480111");

    const disconnected = await requestJson(
      "DELETE",
      "/api/scanner/sessions/" + sessionId + "/connection",
      undefined,
      scannerToken
    );
    expect(disconnected.body.data.disconnected).toBe(true);

    const status = await requestJson("GET", "/api/scanner/sessions/" + sessionId);
    expect(status.body.data.status).toBe("expired");
  });
});
