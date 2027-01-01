import { describe, expect, it } from "vitest";
import React from "react";
import { renderToString } from "react-dom/server";
import { AuditLogsPage } from "../src/pages/AuditLogsPage.jsx";

describe("AuditLogsPage", function () {
  it("renders the owner audit log screen", function () {
    const html = renderToString(React.createElement(AuditLogsPage));

    expect(html).toContain("Audit Log");
    expect(html).toContain("Review activity across the store");
    expect(html).toContain("Request");
    expect(html).toContain("IP address");
  });
});
