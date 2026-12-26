import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createFeatureConfig } from "../src/shared/domain/features.js";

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

describe("centralized feature configuration", function () {
  it("defaults to all capabilities enabled", function () {
    const features = createFeatureConfig({ features: {} });

    expect(features.cashDrawer).toBe(true);
    expect(features.customerCredit).toBe(true);
    expect(features.sellingOptions).toBe(true);
    expect(features.customAmountSales).toBe(true);
    expect(features.catalogExtras).toBe(true);
    expect(features.productImages).toBe(true);
    expect(features.databaseBackup).toBe(true);
  });

  it("enables independently configured features", function () {
    const features = createFeatureConfig({
      features: {
        cashDrawer: true,
        customerCredit: false
      }
    });

    expect(features.cashDrawer).toBe(true);
    expect(features.customerCredit).toBe(false);
  });

  it("ignores the removed STORE_OPERATION_MODE setting", function () {
    process.env.STORE_OPERATION_MODE = "single_user";
    try {
      const fromEnv = createFeatureConfig({ features: {} });
      expect(fromEnv.mode).toBeUndefined();
      expect(fromEnv.cashDrawer).toBe(true);

      const fromOption = createFeatureConfig({ operationMode: "bogus", features: {} });
      expect(fromOption.mode).toBeUndefined();
      expect(fromOption.cashDrawer).toBe(true);
    } finally {
      delete process.env.STORE_OPERATION_MODE;
    }
  });

  it("reports capabilities and blocks disabled routes", async function () {
    const runtime = createApp({
      databasePath: ":memory:",
      features: {
        customerCredit: false
      }
    });
    activeDatabase = runtime.database;

    await new Promise(function listen(resolve) {
      activeServer = runtime.app.listen(0, "127.0.0.1", resolve);
    });

    const address = activeServer.address();
    const baseUrl = "http://127.0.0.1:" + String(address.port);
    const capabilitiesResponse = await fetch(baseUrl + "/api/capabilities");
    const capabilitiesBody = await capabilitiesResponse.json();
    expect(capabilitiesBody.data.customer_credit).toBe(false);
    expect(capabilitiesBody.data.mode).toBeUndefined();
    expect(capabilitiesBody.data.staff_management).toBeUndefined();
    expect(capabilitiesBody.data.roles).toBeUndefined();

    const disabledResponse = await fetch(baseUrl + "/api/customers");
    const disabledBody = await disabledResponse.json();
    expect(disabledResponse.status).toBe(404);
    expect(disabledBody.error.code).toBe("FEATURE_DISABLED");

    const usersResponse = await fetch(baseUrl + "/api/users");
    const usersBody = await usersResponse.json();
    expect(usersResponse.status).toBe(401);
    expect(usersBody.error.code).toBe("UNAUTHORIZED");
  });
});
