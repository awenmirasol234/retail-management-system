import { describe, expect, it, vi } from "vitest";
import {
  createThermalPrinterAdapter,
  getPrinterCapabilities,
  getPrinterPreferences,
  savePrinterPreferences
} from "../src/printer.js";

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: function (key) {
      if (map.has(key)) {
        return map.get(key);
      }
      return null;
    },
    setItem: function (key, val) {
      map.set(key, String(val));
    }
  };
}

describe("Thermal printer Web Serial & WebUSB adapter", function () {
  it("detects browser capabilities safely", function () {
    expect(getPrinterCapabilities(null)).toEqual({
      serialSupported: false,
      usbSupported: false
    });

    const both = getPrinterCapabilities({
      serial: { requestPort: vi.fn() },
      usb: { requestDevice: vi.fn() }
    });
    expect(both).toEqual({
      serialSupported: true,
      usbSupported: true
    });
  });

  it("reads and persists printer preferences with 58mm & serial defaults", function () {
    const storage = createMemoryStorage();
    expect(getPrinterPreferences(storage)).toEqual({
      transport: "serial",
      paperWidth: "58mm",
      baudRate: 9600
    });

    const saved = savePrinterPreferences(
      { transport: "usb", paperWidth: "80mm", baudRate: 115200 },
      storage
    );
    expect(saved).toEqual({
      transport: "usb",
      paperWidth: "80mm",
      baudRate: 115200
    });
    expect(getPrinterPreferences(storage)).toEqual(saved);
  });

  it("connects via Web Serial, writes receipt bytes, and disconnects", async function () {
    const written = [];
    const releaseLock = vi.fn();
    const closePort = vi.fn().mockResolvedValue(undefined);
    const mockPort = {
      open: vi.fn().mockResolvedValue(undefined),
      close: closePort,
      getInfo: function () {
        return { usbVendorId: 1234 };
      },
      writable: {
        getWriter: function () {
          return {
            write: vi.fn(async function (chunk) {
              written.push(chunk);
            }),
            releaseLock: releaseLock
          };
        }
      }
    };

    const adapter = createThermalPrinterAdapter({
      storage: createMemoryStorage(),
      navigatorObj: {
        serial: {
          requestPort: vi.fn().mockResolvedValue(mockPort)
        }
      }
    });

    const status = await adapter.connect({ transport: "serial" });
    expect(status.connected).toBe(true);
    expect(status.transport).toBe("serial");
    expect(mockPort.open).toHaveBeenCalledWith({ baudRate: 9600 });

    const byteCount = await adapter.printTestPage({ storeName: "Test Store" });
    expect(byteCount).toBeGreaterThan(20);
    expect(written.length).toBe(1);
    expect(releaseLock).toHaveBeenCalledTimes(1);

    await adapter.disconnect();
    expect(closePort).toHaveBeenCalledTimes(1);
    expect(adapter.getStatus().connected).toBe(false);
  });

  it("connects via WebUSB, chunks transferOut to 64 bytes, and prints receipts", async function () {
    const transfers = [];
    const closeDevice = vi.fn().mockResolvedValue(undefined);
    const mockDevice = {
      productName: "POS-58 Thermal",
      configuration: {
        interfaces: [
          {
            interfaceNumber: 0,
            alternates: [
              {
                endpoints: [{ direction: "out", type: "bulk", endpointNumber: 2 }]
              }
            ]
          }
        ]
      },
      open: vi.fn().mockResolvedValue(undefined),
      claimInterface: vi.fn().mockResolvedValue(undefined),
      transferOut: vi.fn(async function (ep, data) {
        transfers.push({ ep: ep, size: data.length });
      }),
      close: closeDevice
    };

    const adapter = createThermalPrinterAdapter({
      storage: createMemoryStorage(),
      navigatorObj: {
        usb: {
          requestDevice: vi.fn().mockResolvedValue(mockDevice)
        }
      }
    });

    const status = await adapter.connect({ transport: "usb" });
    expect(status).toEqual({
      connected: true,
      transport: "usb",
      label: "POS-58 Thermal"
    });
    expect(mockDevice.claimInterface).toHaveBeenCalledWith(0);

    await adapter.printReceipt({
      sale: {
        receipt_number: "20261130-0002",
        subtotal_amount: 50,
        discount_amount: 0,
        total_amount: 50,
        payment_method: "CASH",
        amount_paid: 50,
        change_amount: 0
      },
      items: [
        {
          option_name_snapshot: "Bottled Water 500ml",
          quantity: 2,
          unit_price: 25,
          subtotal: 50
        }
      ]
    });

    expect(transfers.length).toBeGreaterThan(1);
    for (let i = 0; i < transfers.length; i = i + 1) {
      expect(transfers[i].ep).toBe(2);
      expect(transfers[i].size).toBeLessThanOrEqual(64);
    }

    await adapter.disconnect();
    expect(closeDevice).toHaveBeenCalledTimes(1);
  });

  it("throws clear errors when unsupported or not connected", async function () {
    const adapter = createThermalPrinterAdapter({
      storage: createMemoryStorage(),
      navigatorObj: {}
    });

    await expect(adapter.connect({ transport: "serial" })).rejects.toThrow(
      "Web Serial is not supported"
    );
    await expect(adapter.connect({ transport: "usb" })).rejects.toThrow(
      "WebUSB is not supported"
    );
    await expect(adapter.printTestPage()).rejects.toThrow("No thermal printer connected");
  });
});
