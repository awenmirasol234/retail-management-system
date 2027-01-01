import { describe, expect, it } from "vitest";
import React from "react";
import { renderToString } from "react-dom/server";
import {
  AuditLogsPage,
  formatAuditActivity,
  formatAuditResult
} from "../src/pages/AuditLogsPage.jsx";

describe("AuditLogsPage", function () {
  it("translates technical requests into understandable activities", function () {
    expect(formatAuditActivity("POST", "/api/products")).toBe("Added a product");
    expect(formatAuditActivity("POST", "/api/sales")).toBe("Completed a sale");
    expect(formatAuditActivity("PATCH", "/api/settings")).toBe("Updated store settings");
    expect(formatAuditActivity("GET", "/api/unknown")).toBe("Performed a system action");
  });

  it("translates response codes into understandable results", function () {
    expect(formatAuditResult(200)).toBe("Completed");
    expect(formatAuditResult(403)).toBe("Access denied");
    expect(formatAuditResult(404)).toBe("Not found");
    expect(formatAuditResult(500)).toBe("System error");
  });

  it("renders the owner audit log screen", function () {
    const html = renderToString(React.createElement(AuditLogsPage));

    expect(html).toContain("Audit Log");
    expect(html).toContain("Review activity across the store");
    expect(html).toContain("Activity");
    expect(html).toContain("Result");
    expect(html).toContain("Source");
  });
});
