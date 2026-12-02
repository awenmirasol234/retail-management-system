import React from "react";
import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { ScannerPage } from "../src/pages/ScannerPage.jsx";

describe("ScannerPage", function () {
  it("renders the standalone pairing screen for a phone", function () {
    const html = renderToString(React.createElement(ScannerPage));
    expect(html).toContain("Wireless Barcode Scanner");
    expect(html).toContain("Pairing code");
    expect(html).toContain("Connect to POS");
  });
});
