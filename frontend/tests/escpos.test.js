import { describe, expect, it } from "vitest";
import {
  buildReceiptEscPosBytes,
  buildTestPrintBytes,
  formatEscPosAmount,
  formatTwoColumnLine,
  getPaperColumns,
  sanitizeEscPosText,
  wrapText
} from "../src/escpos.js";

function decodeAscii(bytes) {
  let out = "";
  for (let i = 0; i < bytes.length; i = i + 1) {
    out = out + String.fromCharCode(bytes[i]);
  }
  return out;
}

describe("ESC/POS formatter & receipt builder", function () {
  it("resolves paper columns for 58mm default and 80mm", function () {
    expect(getPaperColumns("58mm")).toBe(32);
    expect(getPaperColumns(undefined)).toBe(32);
    expect(getPaperColumns("80mm")).toBe(48);
  });

  it("sanitizes peso sign and non-ASCII characters for thermal printers", function () {
    expect(sanitizeEscPosText("₱125.50")).toBe("P125.50");
    expect(sanitizeEscPosText("Café\nMenu")).toBe("Caf? Menu");
    expect(formatEscPosAmount(1250)).toBe("P1,250.00");
    expect(formatEscPosAmount(-50)).toBe("-P50.00");
  });

  it("wraps long lines and formats two-column lines within column width", function () {
    const wrapped = wrapText("123 Mabini Street, Barangay San Isidro, Pasig City", 24);
    expect(wrapped.length).toBeGreaterThan(1);
    for (let i = 0; i < wrapped.length; i = i + 1) {
      expect(wrapped[i].length).toBeLessThanOrEqual(24);
    }

    const row = formatTwoColumnLine("Lucky Me Pancit Canton Calamansi", "P18.00", 32);
    expect(row.length).toBe(32);
    expect(row.endsWith("P18.00")).toBe(true);
    expect(row).toContain("...");
  });

  it("builds valid ESC/POS receipt bytes with init, cut, and all receipt fields", function () {
    const bytes = buildReceiptEscPosBytes({
      paperWidth: "58mm",
      openCashDrawer: true,
      sale: {
        receipt_number: "20261130-0001",
        created_at: "2026-11-30T10:00:00Z",
        cashier_name: "Ate Lorna",
        subtotal_amount: 100,
        discount_amount: 10,
        total_amount: 90,
        payment_method: "CASH",
        amount_paid: 100,
        credit_amount: 0,
        change_amount: 10
      },
      items: [
        {
          option_name_snapshot: "Nescafe Classic 50g",
          quantity: 2,
          unit_price: 50,
          subtotal: 100
        }
      ],
      storeSettings: {
        store_name: "Mang Juan Store",
        tagline: "Always Fresh",
        address: "123 Mabini St",
        phone: "0917-123-4567",
        tax_number: "TIN-123",
        receipt_header: "Welcome!",
        receipt_footer: "Thank you!",
        show_cashier_on_receipt: 1
      }
    });

    expect(bytes).toBeInstanceOf(Uint8Array);
    // Starts with ESC @ (0x1B 0x40)
    expect(bytes[0]).toBe(0x1b);
    expect(bytes[1]).toBe(0x40);
    // Ends with GS V 66 0 (0x1D 0x56 0x42 0x00)
    const len = bytes.length;
    expect(bytes[len - 4]).toBe(0x1d);
    expect(bytes[len - 3]).toBe(0x56);
    expect(bytes[len - 2]).toBe(0x42);
    expect(bytes[len - 1]).toBe(0x00);

    const text = decodeAscii(bytes);
    expect(text).toContain("MANG JUAN STORE");
    expect(text).toContain("OR #20261130-0001");
    expect(text).toContain("Cashier: Ate Lorna");
    expect(text).toContain("Nescafe Classic 50g");
    expect(text).toContain("2 x P50.00");
    expect(text).toContain("-P10.00");
    expect(text).toContain("P90.00");
    expect(text).toContain("Thank you!");
    // Includes ESC p cash drawer command
    expect(text).toContain(String.fromCharCode(0x1b, 0x70, 0x00, 0x19, 0xfa));
  });

  it("builds 80mm test print bytes", function () {
    const bytes = buildTestPrintBytes({
      paperWidth: "80mm",
      storeName: "Retail Management System"
    });
    const text = decodeAscii(bytes);
    expect(text).toContain("ESC/POS PRINTER TEST");
    expect(text).toContain("80mm (48 cols)");
    expect(text).toContain("Connection verified.");
  });
});
