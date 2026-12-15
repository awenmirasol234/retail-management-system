import { Printer } from "lucide-react";
import { getPrinterCapabilities } from "../printer.js";
import { Button } from "./Button.jsx";
import { Select } from "./Select.jsx";

export function PrinterSettingsSection(props) {
  const printerPrefs = props.printerPrefs;
  const printerStatus = props.printerStatus;
  const printerBusy = props.printerBusy;
  const handlePrinterPrefChange = props.onPrinterPrefChange;
  const handleTogglePrinterConnection = props.onTogglePrinterConnection;
  const handleTestThermalPrint = props.onTestThermalPrint;

  const printerCaps = getPrinterCapabilities();
  let serialOptionLabel = "Web Serial (Unsupported)";
  if (printerCaps.serialSupported) {
    serialOptionLabel = "Web Serial";
  }
  let usbOptionLabel = "WebUSB (Unsupported)";
  if (printerCaps.usbSupported) {
    usbOptionLabel = "WebUSB";
  }
  let printerConnectionLabel = "Not connected";
  if (printerStatus.connected) {
    printerConnectionLabel = "Connected: " + (printerStatus.label || "Thermal Printer");
  }
  let connectPrinterButtonLabel = "Connect Printer";
  if (printerStatus.connected) {
    connectPrinterButtonLabel = "Disconnect";
  }

  return (
  <div className="border-t border-[#E9E9E9] pt-4 space-y-3">
    <div className="flex items-center justify-between gap-2">
      <span className="text-xs font-semibold text-[#171717]">
        Hardware ESC/POS Printer
      </span>
      <span className="text-2xs font-medium text-[#777777]">
        {printerConnectionLabel}
      </span>
    </div>

    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <Select
        label="Connection"
        size="sm"
        value={printerPrefs.transport}
        onChange={function (e) {
          handlePrinterPrefChange("transport", e.target.value);
        }}
        disabled={printerStatus.connected || printerBusy}
        options={[
          {
            value: "serial",
            label: serialOptionLabel
          },
          {
            value: "usb",
            label: usbOptionLabel
          }
        ]}
      />

      <Select
        label="Paper Width"
        size="sm"
        value={printerPrefs.paperWidth}
        onChange={function (e) {
          handlePrinterPrefChange("paperWidth", e.target.value);
        }}
        disabled={printerBusy}
        options={[
          { value: "58mm", label: "58mm (32 cols)" },
          { value: "80mm", label: "80mm (48 cols)" }
        ]}
      />
    </div>

    <div className="flex flex-wrap items-center gap-2">
      <Button
        type="button"
        variant="secondary"
        size="sm"
        onClick={handleTogglePrinterConnection}
        disabled={printerBusy}
      >
        <Printer className="h-4 w-4" />
        <span>{connectPrinterButtonLabel}</span>
      </Button>

      <Button
        type="button"
        variant="secondary"
        size="sm"
        onClick={handleTestThermalPrint}
        disabled={!printerStatus.connected || printerBusy}
      >
        <span>Test Print</span>
      </Button>
    </div>
  </div>
  );
}
