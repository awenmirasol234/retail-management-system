import { buildReceiptEscPosBytes, buildTestPrintBytes } from "./escpos.js";

const PREFS_STORAGE_KEY = "storeflow_printer_prefs";
const DEFAULT_BAUD_RATE = 9600;
const USB_CHUNK_SIZE = 64;

function getDefaultNavigator(customNavigator) {
  if (customNavigator !== undefined) {
    return customNavigator;
  }
  if (typeof navigator !== "undefined") {
    return navigator;
  }
  return null;
}

function getDefaultStorage(customStorage) {
  if (customStorage !== undefined) {
    return customStorage;
  }
  if (typeof window !== "undefined" && window.localStorage) {
    return window.localStorage;
  }
  return null;
}

export function getPrinterCapabilities(customNavigator) {
  const nav = getDefaultNavigator(customNavigator);
  const serialSupported = Boolean(nav && nav.serial && typeof nav.serial.requestPort === "function");
  const usbSupported = Boolean(nav && nav.usb && typeof nav.usb.requestDevice === "function");
  return {
    serialSupported: serialSupported,
    usbSupported: usbSupported
  };
}

export function getPrinterPreferences(customStorage) {
  const defaults = {
    transport: "serial",
    paperWidth: "58mm",
    baudRate: DEFAULT_BAUD_RATE
  };

  const storage = getDefaultStorage(customStorage);
  if (!storage || typeof storage.getItem !== "function") {
    return defaults;
  }

  try {
    const raw = storage.getItem(PREFS_STORAGE_KEY);
    if (!raw) {
      return defaults;
    }
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") {
      return defaults;
    }

    let transport = "serial";
    if (parsed.transport === "usb") {
      transport = "usb";
    }

    let paperWidth = "58mm";
    if (parsed.paperWidth === "80mm") {
      paperWidth = "80mm";
    }

    let baudRate = DEFAULT_BAUD_RATE;
    const parsedBaud = Number(parsed.baudRate);
    if (Number.isInteger(parsedBaud) && parsedBaud > 0) {
      baudRate = parsedBaud;
    }

    return {
      transport: transport,
      paperWidth: paperWidth,
      baudRate: baudRate
    };
  } catch (error) {
    return defaults;
  }
}

export function savePrinterPreferences(prefs, customStorage) {
  const current = getPrinterPreferences(customStorage);
  const next = {
    transport: current.transport,
    paperWidth: current.paperWidth,
    baudRate: current.baudRate
  };

  if (prefs && (prefs.transport === "serial" || prefs.transport === "usb")) {
    next.transport = prefs.transport;
  }
  if (prefs && (prefs.paperWidth === "58mm" || prefs.paperWidth === "80mm")) {
    next.paperWidth = prefs.paperWidth;
  }
  if (prefs && Number.isInteger(Number(prefs.baudRate)) && Number(prefs.baudRate) > 0) {
    next.baudRate = Number(prefs.baudRate);
  }

  const storage = getDefaultStorage(customStorage);
  if (storage && typeof storage.setItem === "function") {
    try {
      storage.setItem(PREFS_STORAGE_KEY, JSON.stringify(next));
    } catch (error) {
      // Ignore storage quota errors
    }
  }
  return next;
}

function findUsbOutEndpoint(device) {
  if (!device || !device.configuration || !Array.isArray(device.configuration.interfaces)) {
    return null;
  }

  const interfaces = device.configuration.interfaces;
  for (let i = 0; i < interfaces.length; i = i + 1) {
    const iface = interfaces[i];
    const alternates = iface.alternates || [];
    for (let j = 0; j < alternates.length; j = j + 1) {
      const alt = alternates[j];
      const endpoints = alt.endpoints || [];
      for (let k = 0; k < endpoints.length; k = k + 1) {
        const ep = endpoints[k];
        if (ep.direction === "out" && ep.type === "bulk") {
          return {
            interfaceNumber: iface.interfaceNumber,
            endpointNumber: ep.endpointNumber
          };
        }
      }
    }
  }
  return null;
}

export function createThermalPrinterAdapter(deps) {
  let safeDeps = deps;
  if (!safeDeps) {
    safeDeps = {};
  }

  let activeConnection = null;

  function getStatus() {
    if (!activeConnection) {
      return {
        connected: false,
        transport: null,
        label: ""
      };
    }
    return {
      connected: true,
      transport: activeConnection.transport,
      label: activeConnection.label
    };
  }

  async function disconnect() {
    if (!activeConnection) {
      return;
    }

    const conn = activeConnection;
    activeConnection = null;

    if (conn.transport === "serial" && conn.port && typeof conn.port.close === "function") {
      try {
        await conn.port.close();
      } catch (error) {
        // Ignore already-closed serial port
      }
      return;
    }

    if (conn.transport === "usb" && conn.device && typeof conn.device.close === "function") {
      try {
        await conn.device.close();
      } catch (error) {
        // Ignore already-closed USB device
      }
    }
  }

  async function connect(options) {
    let safeOptions = options;
    if (!safeOptions) {
      safeOptions = {};
    }

    const prefs = getPrinterPreferences(safeDeps.storage);
    let transport = prefs.transport;
    if (safeOptions.transport === "serial" || safeOptions.transport === "usb") {
      transport = safeOptions.transport;
    }

    let baudRate = prefs.baudRate;
    if (Number.isInteger(Number(safeOptions.baudRate)) && Number(safeOptions.baudRate) > 0) {
      baudRate = Number(safeOptions.baudRate);
    }

    const nav = getDefaultNavigator(safeDeps.navigatorObj);
    const caps = getPrinterCapabilities(nav);

    await disconnect();

    if (transport === "serial") {
      if (!caps.serialSupported) {
        throw new Error("Web Serial is not supported in this browser");
      }

      const port = await nav.serial.requestPort();
      await port.open({ baudRate: baudRate });

      let serialLabel = "Serial Thermal Printer";
      if (typeof port.getInfo === "function") {
        const info = port.getInfo();
        if (info && info.usbVendorId) {
          serialLabel = "Serial Printer (" + String(info.usbVendorId) + ")";
        }
      }

      activeConnection = {
        transport: "serial",
        port: port,
        label: serialLabel
      };
      return getStatus();
    }

    if (!caps.usbSupported) {
      throw new Error("WebUSB is not supported in this browser");
    }

    const device = await nav.usb.requestDevice({
      filters: [{ classCode: 7 }]
    });
    await device.open();
    if (!device.configuration && typeof device.selectConfiguration === "function") {
      await device.selectConfiguration(1);
    }

    const endpoint = findUsbOutEndpoint(device);
    if (!endpoint) {
      await device.close();
      throw new Error("No bulk OUT endpoint found on selected USB printer");
    }

    await device.claimInterface(endpoint.interfaceNumber);

    let usbLabel = "USB Thermal Printer";
    if (device.productName) {
      usbLabel = String(device.productName);
    }

    activeConnection = {
      transport: "usb",
      device: device,
      interfaceNumber: endpoint.interfaceNumber,
      endpointNumber: endpoint.endpointNumber,
      label: usbLabel
    };
    return getStatus();
  }

  async function printBytes(bytes) {
    if (!activeConnection) {
      throw new Error("No thermal printer connected");
    }
    if (!(bytes instanceof Uint8Array) || bytes.length === 0) {
      throw new Error("Print payload must be a non-empty byte array");
    }

    if (activeConnection.transport === "serial") {
      const writable = activeConnection.port.writable;
      if (!writable || typeof writable.getWriter !== "function") {
        throw new Error("Connected serial printer is not writable");
      }
      const writer = writable.getWriter();
      try {
        await writer.write(bytes);
      } finally {
        if (typeof writer.releaseLock === "function") {
          writer.releaseLock();
        }
      }
      return;
    }

    const device = activeConnection.device;
    const endpointNumber = activeConnection.endpointNumber;
    let offset = 0;
    while (offset < bytes.length) {
      const slice = bytes.slice(offset, offset + USB_CHUNK_SIZE);
      await device.transferOut(endpointNumber, slice);
      offset = offset + USB_CHUNK_SIZE;
    }
  }

  async function printReceipt(options) {
    const prefs = getPrinterPreferences(safeDeps.storage);
    const merged = Object.assign({}, options, {
      paperWidth: (options && options.paperWidth) || prefs.paperWidth
    });
    const bytes = buildReceiptEscPosBytes(merged);
    await printBytes(bytes);
    return bytes.length;
  }

  async function printTestPage(options) {
    const prefs = getPrinterPreferences(safeDeps.storage);
    const merged = Object.assign({}, options, {
      paperWidth: (options && options.paperWidth) || prefs.paperWidth
    });
    const bytes = buildTestPrintBytes(merged);
    await printBytes(bytes);
    return bytes.length;
  }

  return {
    getStatus: getStatus,
    connect: connect,
    disconnect: disconnect,
    printBytes: printBytes,
    printReceipt: printReceipt,
    printTestPage: printTestPage
  };
}

export const thermalPrinter = createThermalPrinterAdapter();
