import { describe, expect, it } from "vitest";
import { createScannerRelay } from "../src/scanner/relay.js";

describe("scanner relay", function () {
  it("pairs one phone, relays a barcode once, and tracks heartbeats", function () {
    let currentTime = 1000;
    const relay = createScannerRelay({
      now() {
        return currentTime;
      }
    });
    const session = relay.createSession("cashier-1");
    const paired = relay.pair(session.pairing_code);

    expect(paired.session_id).toBe(session.session_id);
    expect(relay.getStatus(session.session_id, "cashier-1").status).toBe("connected");
    expect(relay.submitScan(session.session_id, paired.scanner_token, " 480111 ")).toEqual({
      accepted: true,
      duplicate: false
    });
    expect(relay.submitScan(session.session_id, paired.scanner_token, "480111")).toEqual({
      accepted: false,
      duplicate: true
    });
    expect(relay.takeScans(session.session_id, "cashier-1")).toHaveLength(1);
    expect(relay.takeScans(session.session_id, "cashier-1")).toHaveLength(0);

    currentTime = currentTime + 31 * 1000;
    expect(relay.getStatus(session.session_id, "cashier-1").status).toBe("disconnected");
    relay.heartbeat(session.session_id, paired.scanner_token);
    expect(relay.getStatus(session.session_id, "cashier-1").status).toBe("connected");
  });

  it("rejects reused pairing codes, unauthorized owners, invalid barcodes, and expired sessions", function () {
    let currentTime = 0;
    const relay = createScannerRelay({
      now() {
        return currentTime;
      }
    });
    const session = relay.createSession("cashier-1");
    const paired = relay.pair(session.pairing_code);

    expect(function pairAgain() {
      relay.pair(session.pairing_code);
    }).toThrow("invalid or expired");
    expect(function readAsOtherUser() {
      relay.getStatus(session.session_id, "cashier-2");
    }).toThrow("not found");
    expect(function submitEmptyBarcode() {
      relay.submitScan(session.session_id, paired.scanner_token, "");
    }).toThrow("Barcode must contain");

    currentTime = 12 * 60 * 60 * 1000;
    expect(function readExpiredSession() {
      relay.getStatus(session.session_id, "cashier-1");
    }).toThrow("not found or expired");
  });

  it("expires unclaimed pairing codes", function () {
    let currentTime = 0;
    const relay = createScannerRelay({
      now() {
        return currentTime;
      }
    });
    const session = relay.createSession("cashier-1");
    currentTime = 2 * 60 * 1000;

    expect(relay.getStatus(session.session_id, "cashier-1").status).toBe("expired");
    expect(function pairExpiredCode() {
      relay.pair(session.pairing_code);
    }).toThrow("invalid or expired");
  });

  it("lets the paired phone disconnect and prevents further scans", function () {
    const relay = createScannerRelay();
    const session = relay.createSession("cashier-1");
    const paired = relay.pair(session.pairing_code);

    expect(relay.disconnectScanner(session.session_id, paired.scanner_token)).toEqual({
      disconnected: true
    });
    expect(relay.getStatus(session.session_id, "cashier-1").status).toBe("expired");
    expect(function sendAfterDisconnect() {
      relay.submitScan(session.session_id, paired.scanner_token, "480111");
    }).toThrow("Scanner authentication required");
  });
});
