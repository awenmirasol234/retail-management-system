import { useEffect, useState } from "react";
import {
  CheckCircle2,
  CloudUpload,
  Database,
  Download,
  KeyRound,
  Printer,
  Receipt,
  Save,
  Sliders,
  Store,
  Users
} from "lucide-react";
import { api } from "../api.js";
import {
  getPrinterCapabilities,
  getPrinterPreferences,
  savePrinterPreferences,
  thermalPrinter
} from "../printer.js";
import { Button } from "../components/Button.jsx";
import { FormActions } from "../components/FormActions.jsx";
import { Input } from "../components/Input.jsx";
import { Modal } from "../components/Modal.jsx";
import { Select } from "../components/Select.jsx";
import { PageHeader } from "../components/PageHeader.jsx";
import { PageLayout } from "../components/PageLayout.jsx";
import { ErrorBanner } from "../components/ErrorBanner.jsx";
import { Skeleton } from "../components/Skeleton.jsx";
import { useDelayedSkeleton } from "../use-delayed-skeleton.js";

function normalizeSettings(data) {
  let settings = data;
  if (!settings) {
    settings = {};
  }

  let threshold = Number(settings.default_low_stock_threshold);
  if (!Number.isInteger(threshold) || threshold < 0) {
    threshold = 5;
  }

  let soundEnabled = Number(settings.sound_enabled);
  if (soundEnabled !== 0 && soundEnabled !== 1) {
    soundEnabled = 1;
  }

  let showCashier = Number(settings.show_cashier_on_receipt);
  if (showCashier !== 0 && showCashier !== 1) {
    showCashier = 1;
  }

  let cloudSyncEnabled = Number(settings.cloud_sync_enabled);
  if (cloudSyncEnabled !== 0 && cloudSyncEnabled !== 1) {
    cloudSyncEnabled = 0;
  }

  let cloudSyncInterval = "OFF";
  if (settings.cloud_sync_interval === "HOURLY" || settings.cloud_sync_interval === "DAILY") {
    cloudSyncInterval = settings.cloud_sync_interval;
  }

  return {
    store_name: settings.store_name || "",
    tagline: settings.tagline || "",
    address: settings.address || "",
    phone: settings.phone || "",
    tax_number: settings.tax_number || "",
    receipt_header: settings.receipt_header || "",
    receipt_footer: settings.receipt_footer || "",
    default_low_stock_threshold: threshold,
    sound_enabled: soundEnabled,
    show_cashier_on_receipt: showCashier,
    cloud_sync_enabled: cloudSyncEnabled,
    cloud_sync_url: settings.cloud_sync_url || "",
    cloud_sync_interval: cloudSyncInterval,
    cloud_sync_last_at: settings.cloud_sync_last_at || "",
    cloud_sync_last_status: settings.cloud_sync_last_status || "",
    cloud_sync_last_error: settings.cloud_sync_last_error || ""
  };
}

export function SettingsPage(props) {
  const currentUser = props.currentUser;

  const [loading, setLoading] = useState(true);
  const [settingsLoadFailed, setSettingsLoadFailed] = useState(false);
  const showSettingsSkeleton = useDelayedSkeleton(loading) && loading;
  const [saving, setSaving] = useState(false);
  const [downloadingBackup, setDownloadingBackup] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const [isChangePinOpen, setIsChangePinOpen] = useState(false);
  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [pinError, setPinError] = useState("");
  const [changingPin, setChangingPin] = useState(false);

  const [printerPrefs, setPrinterPrefs] = useState(function initPrinterPrefs() {
    return getPrinterPreferences();
  });
  const [printerStatus, setPrinterStatus] = useState(function initPrinterStatus() {
    return thermalPrinter.getStatus();
  });
  const [printerBusy, setPrinterBusy] = useState(false);
  const [syncingCloud, setSyncingCloud] = useState(false);

  const [formData, setFormData] = useState({
    store_name: "Retail Management System",
    tagline: "",
    address: "",
    phone: "",
    tax_number: "",
    receipt_header: "",
    receipt_footer: "",
    default_low_stock_threshold: 5,
    sound_enabled: 1,
    show_cashier_on_receipt: 1,
    cloud_sync_enabled: 0,
    cloud_sync_url: "",
    cloud_sync_interval: "OFF",
    cloud_sync_last_at: "",
    cloud_sync_last_status: "",
    cloud_sync_last_error: ""
  });

  useEffect(function loadSettings() {
    let isMounted = true;
    setLoading(true);

    api.getSettings()
      .then(function (result) {
        if (!isMounted) {
          return;
        }
        let data = result;
        if (result && result.data) {
          data = result.data;
        }
        if (data) {
          const normalized = normalizeSettings(data);
          setFormData(normalized);
          try {
            if (typeof window !== "undefined" && window.localStorage) {
              window.localStorage.setItem("storeflow_sound_enabled", String(normalized.sound_enabled));
            }
          } catch (error) {
            // Ignore storage access errors
          }
        }
        setSettingsLoadFailed(false);
        setLoading(false);
      })
      .catch(function (error) {
        if (!isMounted) {
          return;
        }
        setSettingsLoadFailed(true);
        setErrorMessage(error.message || "Failed to load store settings");
        setLoading(false);
      });

    return function cleanup() {
      isMounted = false;
    };
  }, []);

  function handleFieldChange(field, value) {
    setSuccessMessage("");
    setErrorMessage("");
    setFormData(function (prev) {
      const next = Object.assign({}, prev);
      next[field] = value;
      return next;
    });
  }

  async function handleSave(event) {
    if (event && event.preventDefault) {
      event.preventDefault();
    }
    if (saving || loading) {
      return;
    }
    setSaving(true);
    setErrorMessage("");
    setSuccessMessage("");

    if (!formData.store_name || formData.store_name.trim().length === 0) {
      setErrorMessage("Store name is required");
      setSaving(false);
      return;
    }

    try {
      const payload = {
        store_name: formData.store_name.trim(),
        tagline: formData.tagline.trim(),
        address: formData.address.trim(),
        phone: formData.phone.trim(),
        tax_number: formData.tax_number.trim(),
        receipt_header: formData.receipt_header.trim(),
        receipt_footer: formData.receipt_footer.trim(),
        default_low_stock_threshold: Number(formData.default_low_stock_threshold),
        sound_enabled: formData.sound_enabled,
        show_cashier_on_receipt: formData.show_cashier_on_receipt,
        cloud_sync_enabled: formData.cloud_sync_enabled,
        cloud_sync_url: formData.cloud_sync_url.trim(),
        cloud_sync_interval: formData.cloud_sync_interval
      };

      const result = await api.updateSettings(payload);
      let saved = result;
      if (result && result.data) {
        saved = result.data;
      }
      if (saved) {
        const normalizedSaved = normalizeSettings(saved);
        setFormData(normalizedSaved);
        try {
          if (typeof window !== "undefined" && window.localStorage) {
            window.localStorage.setItem("storeflow_sound_enabled", String(normalizedSaved.sound_enabled));
          }
        } catch (error) {
          // Ignore storage access errors
        }
      }
      setSuccessMessage("Settings saved successfully");
    } catch (error) {
      setErrorMessage(error.message || "Failed to save settings");
    } finally {
      setSaving(false);
    }
  }

  async function handleDownloadBackup() {
    setDownloadingBackup(true);
    setErrorMessage("");
    try {
      await api.downloadBackup();
      setSuccessMessage("Database backup downloaded successfully");
    } catch (error) {
      setErrorMessage(error.message || "Failed to download backup");
    } finally {
      setDownloadingBackup(false);
    }
  }

  function openChangePinModal() {
    setCurrentPin("");
    setNewPin("");
    setConfirmPin("");
    setPinError("");
    setIsChangePinOpen(true);
  }

  function closeChangePinModal() {
    if (changingPin) {
      return;
    }
    setIsChangePinOpen(false);
    setCurrentPin("");
    setNewPin("");
    setConfirmPin("");
    setPinError("");
  }

  async function handleChangePinSubmit(event) {
    if (event && event.preventDefault) {
      event.preventDefault();
    }
    if (changingPin) {
      return;
    }

    setPinError("");

    if (!currentPin || currentPin.length < 4 || currentPin.length > 8) {
      setPinError("Current PIN must be 4 to 8 digits");
      return;
    }
    if (!newPin || newPin.length < 4 || newPin.length > 8) {
      setPinError("New PIN must be 4 to 8 digits");
      return;
    }
    if (newPin !== confirmPin) {
      setPinError("New PIN and confirmation do not match");
      return;
    }
    if (newPin === currentPin) {
      setPinError("New PIN must be different from current PIN");
      return;
    }

    setChangingPin(true);
    try {
      await api.changePin({
        current_pin: currentPin,
        new_pin: newPin
      });
      setIsChangePinOpen(false);
      setCurrentPin("");
      setNewPin("");
      setConfirmPin("");
      setPinError("");
      setErrorMessage("");
      setSuccessMessage("PIN updated successfully");
    } catch (error) {
      setPinError(error.message || "Failed to update PIN");
    } finally {
      setChangingPin(false);
    }
  }

  function handlePrinterPrefChange(field, value) {
    const patch = {};
    patch[field] = value;
    const updated = savePrinterPreferences(patch);
    setPrinterPrefs(updated);
  }

  async function handleTogglePrinterConnection() {
    if (printerBusy) {
      return;
    }
    setPrinterBusy(true);
    setErrorMessage("");
    setSuccessMessage("");
    try {
      if (printerStatus.connected) {
        await thermalPrinter.disconnect();
        setPrinterStatus(thermalPrinter.getStatus());
        setSuccessMessage("Thermal printer disconnected");
      } else {
        const status = await thermalPrinter.connect({
          transport: printerPrefs.transport,
          baudRate: printerPrefs.baudRate
        });
        setPrinterStatus(status);
        setSuccessMessage("Connected to " + (status.label || "thermal printer"));
      }
    } catch (error) {
      setErrorMessage(error.message || "Failed to connect thermal printer");
    } finally {
      setPrinterBusy(false);
    }
  }

  async function handleTestThermalPrint() {
    if (printerBusy || !printerStatus.connected) {
      return;
    }
    setPrinterBusy(true);
    setErrorMessage("");
    setSuccessMessage("");
    try {
      await thermalPrinter.printTestPage({
        paperWidth: printerPrefs.paperWidth,
        storeName: formData.store_name
      });
      setSuccessMessage("Test receipt sent to thermal printer");
    } catch (error) {
      setErrorMessage(error.message || "Failed to send test print");
    } finally {
      setPrinterBusy(false);
    }
  }

  async function handleCloudSyncNow() {
    if (syncingCloud || loading) {
      return;
    }
    setSyncingCloud(true);
    setErrorMessage("");
    setSuccessMessage("");
    try {
      const result = await api.syncDatabaseToCloud();
      let syncData = result;
      if (result && result.data) {
        syncData = result.data;
      }
      setFormData(function (prev) {
        return Object.assign({}, prev, {
          cloud_sync_last_at: (syncData && syncData.synced_at) || prev.cloud_sync_last_at,
          cloud_sync_last_status: "SUCCESS",
          cloud_sync_last_error: ""
        });
      });
      setSuccessMessage("Database snapshot synced to cloud");
    } catch (error) {
      setFormData(function (prev) {
        return Object.assign({}, prev, {
          cloud_sync_last_status: "FAILED",
          cloud_sync_last_error: error.message || "Cloud sync failed"
        });
      });
      setErrorMessage(error.message || "Failed to sync database to cloud");
    } finally {
      setSyncingCloud(false);
    }
  }

  let pinErrorBanner = null;
  if (pinError) {
    pinErrorBanner = (
      <ErrorBanner
        message={pinError}
        onDismiss={function () {
          setPinError("");
        }}
      />
    );
  }

  let updatePinLabel = "Update PIN";
  if (changingPin) {
    updatePinLabel = "Updating...";
  }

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

  let syncNowLabel = "Sync Now";
  if (syncingCloud) {
    syncNowLabel = "Syncing...";
  }

  let cloudSyncStatusText = "Never synced";
  if (formData.cloud_sync_last_status === "SUCCESS") {
    cloudSyncStatusText = "Last sync succeeded";
    if (formData.cloud_sync_last_at) {
      cloudSyncStatusText = cloudSyncStatusText + " (" + formData.cloud_sync_last_at.slice(0, 16).replace("T", " ") + " UTC)";
    }
  } else if (formData.cloud_sync_last_status === "FAILED") {
    cloudSyncStatusText = "Last sync failed";
    if (formData.cloud_sync_last_error) {
      cloudSyncStatusText = cloudSyncStatusText + ": " + formData.cloud_sync_last_error;
    }
  }

  let errorBanner = null;
  if (errorMessage) {
    errorBanner = (
      <ErrorBanner
        message={errorMessage}
        className="mb-4 sm:mb-5"
        onDismiss={function () {
          setErrorMessage("");
        }}
      />
    );
  }

  let successBanner = null;
  if (successMessage) {
    successBanner = (
      <div
        role="status"
        className="mb-4 sm:mb-5 flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
      >
        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
        <span>{successMessage}</span>
      </div>
    );
  }

  let previewTagline = null;
  if (formData.tagline) {
    previewTagline = <div className="text-2xs text-[#777777]">{formData.tagline}</div>;
  }

  let previewAddress = null;
  if (formData.address) {
    previewAddress = <div className="text-2xs text-[#777777]">{formData.address}</div>;
  }

  let previewContact = null;
  if (formData.phone || formData.tax_number) {
    let phoneRow = null;
    if (formData.phone) {
      phoneRow = <div>{"Tel: " + formData.phone}</div>;
    }
    let taxRow = null;
    if (formData.tax_number) {
      taxRow = <div>{"TIN: " + formData.tax_number}</div>;
    }
    previewContact = (
      <div className="text-2xs text-[#777777] space-y-0.5">
        {phoneRow}
        {taxRow}
      </div>
    );
  }

  let previewHeaderNote = null;
  if (formData.receipt_header) {
    previewHeaderNote = (
      <div className="text-2xs text-[#171717] italic pt-1">{formData.receipt_header}</div>
    );
  }

  let previewCashier = null;
  if (formData.show_cashier_on_receipt === 1) {
    let cashierName = "Staff";
    if (currentUser && (currentUser.full_name || currentUser.username)) {
      cashierName = currentUser.full_name || currentUser.username;
    }
    previewCashier = <div className="text-tiny text-[#171717]">{"Cashier: " + cashierName}</div>;
  }

  let previewFooterNote = null;
  if (formData.receipt_footer) {
    previewFooterNote = (
      <div className="text-center border-t border-dashed border-[#E9E9E9] pt-2 mt-2 text-2xs text-[#777777]">
        {formData.receipt_footer}
      </div>
    );
  }

  let saveButtonText = "Save Settings";
  if (saving) {
    saveButtonText = "Saving Changes...";
  }

  let downloadButtonText = "Download Backup";
  if (downloadingBackup) {
    downloadButtonText = "Preparing...";
  }

  return (
    <PageLayout scroll={true}>
      <PageHeader title="Store Settings" stackOnMobile={true}>
        <Button
          type="submit"
          form="settings-form"
          variant="primary"
          disabled={loading || saving || settingsLoadFailed}
        >
          <Save className="h-4 w-4" />
          <span>{saveButtonText}</span>
        </Button>
      </PageHeader>

      {errorBanner}
      {successBanner}

      {showSettingsSkeleton && (
        <div role="status" aria-label="Loading settings" className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-12">
          <div className="space-y-4 sm:space-y-5 lg:col-span-7">
            <div className="rounded-2xl border border-[#E9E9E9] bg-white p-4 sm:p-5">
              <Skeleton className="mb-5 h-5 w-32" />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Skeleton className="h-10 sm:col-span-2" />
                <Skeleton className="h-10" />
                <Skeleton className="h-10" />
                <Skeleton className="h-10" />
                <Skeleton className="h-10" />
              </div>
            </div>
            <div className="rounded-2xl border border-[#E9E9E9] bg-white p-4 sm:p-5">
              <Skeleton className="mb-5 h-5 w-48" />
              <Skeleton className="h-10 w-full sm:w-1/2" />
            </div>
            <Skeleton className="h-24 rounded-2xl border border-[#E9E9E9] bg-white" />
            <Skeleton className="h-24 rounded-2xl border border-[#E9E9E9] bg-white" />
          </div>
          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-[#E9E9E9] bg-white p-4 sm:p-5">
              <Skeleton className="mb-5 h-5 w-52" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="mt-4 h-10 w-full" />
              <Skeleton className="mx-auto mt-5 h-64 w-64 max-w-full rounded-xl" />
            </div>
          </div>
        </div>
      )}

      {!loading && !settingsLoadFailed && <form id="settings-form" onSubmit={handleSave} className="space-y-4 sm:space-y-5">
        <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-12">
          {/* Left Column: Profile, Preferences, Disaster Recovery */}
          <div className="space-y-4 sm:space-y-5 lg:col-span-7">
            {/* Section 1: Store Profile */}
            <div className="rounded-2xl border border-[#E9E9E9] bg-white p-4 sm:p-5">
              <div className="mb-3.5 flex items-center gap-2">
                <Store className="h-4 w-4 text-[#171717]" />
                <h2 className="text-base font-semibold text-[#171717]">Store Profile</h2>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <Input
                    label="Store Name *"
                    value={formData.store_name}
                    onChange={function (e) {
                      handleFieldChange("store_name", e.target.value);
                    }}
                    placeholder="Store Name"
                    required={true}
                    disabled={loading}
                  />
                </div>

                <div>
                  <Input
                    label="Tagline"
                    value={formData.tagline}
                    onChange={function (e) {
                      handleFieldChange("tagline", e.target.value);
                    }}
                    placeholder="Optional tagline"
                    disabled={loading}
                  />
                </div>

                <div>
                  <Input
                    label="Phone"
                    value={formData.phone}
                    onChange={function (e) {
                      handleFieldChange("phone", e.target.value);
                    }}
                    placeholder="Phone number"
                    disabled={loading}
                  />
                </div>

                <div>
                  <Input
                    label="TIN"
                    value={formData.tax_number}
                    onChange={function (e) {
                      handleFieldChange("tax_number", e.target.value);
                    }}
                    placeholder="Tax Identification Number"
                    disabled={loading}
                  />
                </div>

                <div>
                  <Input
                    label="Address"
                    value={formData.address}
                    onChange={function (e) {
                      handleFieldChange("address", e.target.value);
                    }}
                    placeholder="Store address"
                    disabled={loading}
                  />
                </div>
              </div>
            </div>

            {/* Section 2: POS & Inventory Preferences */}
            <div className="rounded-2xl border border-[#E9E9E9] bg-white p-4 sm:p-5">
              <div className="mb-3.5 flex items-center gap-2">
                <Sliders className="h-4 w-4 text-[#171717]" />
                <h2 className="text-base font-semibold text-[#171717]">POS & Inventory Preferences</h2>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <Input
                    label="Low Stock Threshold"
                    type="number"
                    min="0"
                    max="10000"
                    step="1"
                    value={formData.default_low_stock_threshold}
                    onChange={function (e) {
                      handleFieldChange("default_low_stock_threshold", e.target.value);
                    }}
                    disabled={loading}
                  />
                </div>

                <div className="flex items-center pt-2 sm:pt-6">
                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.sound_enabled === 1}
                      onChange={function (e) {
                        let val = 0;
                        if (e.target.checked) {
                          val = 1;
                        }
                        handleFieldChange("sound_enabled", val);
                      }}
                      disabled={loading}
                      className="h-4 w-4 rounded border-[#E9E9E9] text-[#171717] focus:ring-[#171717]/10 accent-[#171717]"
                    />
                    <span className="text-sm text-[#171717]">Play sound on checkout</span>
                  </label>
                </div>
              </div>
            </div>

            {/* Section 3: Account Security */}
            <div className="rounded-2xl border border-[#E9E9E9] bg-white p-4 sm:p-5">
              <div className="mb-3.5 flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[#171717]" />
                <h2 className="text-base font-semibold text-[#171717]">Account Security</h2>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4">
                <span className="text-sm text-[#777777]">
                  Update your personal 4–8 digit terminal PIN
                </span>

                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={openChangePinModal}
                  className="shrink-0"
                >
                  <KeyRound className="h-4 w-4" />
                  <span>Change PIN</span>
                </Button>
              </div>
            </div>

            {/* Section 4: Staff & Access */}
            {(!props.capabilities || props.capabilities.staff_management) && (
            <div className="rounded-2xl border border-[#E9E9E9] bg-white p-4 sm:p-5">
              <div className="mb-3.5 flex items-center gap-2">
                <Users className="h-4 w-4 text-[#171717]" />
                <h2 className="text-base font-semibold text-[#171717]">Staff & Access</h2>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4">
                <span className="text-sm text-[#777777]">
                  Manage cashier and owner accounts with terminal PIN access
                </span>

                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={function openStaff() {
                    if (typeof props.onOpenUserModal === "function") {
                      props.onOpenUserModal();
                    }
                  }}
                  className="shrink-0"
                >
                  <Users className="h-4 w-4" />
                  <span>Manage Staff</span>
                </Button>
              </div>
            </div>
            )}

            {/* Section 4: Database & Disaster Recovery */}
            {(!props.capabilities || props.capabilities.database_backup) && (
            <div className="rounded-2xl border border-[#E9E9E9] bg-white p-4 sm:p-5">
              <div className="mb-3.5 flex items-center gap-2">
                <Database className="h-4 w-4 text-[#171717]" />
                <h2 className="text-base font-semibold text-[#171717]">Database & Disaster Recovery</h2>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4">
                <span className="text-sm text-[#777777]">
                  Download a copy of the SQLite database (.db)
                </span>

                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={handleDownloadBackup}
                  disabled={downloadingBackup}
                  className="shrink-0"
                >
                  <Download className="h-4 w-4" />
                  <span>{downloadButtonText}</span>
                </Button>
              </div>

              <div className="mt-4 border-t border-[#E9E9E9] pt-4 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.cloud_sync_enabled === 1}
                      onChange={function (e) {
                        let val = 0;
                        if (e.target.checked) {
                          val = 1;
                        }
                        handleFieldChange("cloud_sync_enabled", val);
                      }}
                      disabled={loading}
                      className="h-4 w-4 rounded border-[#E9E9E9] text-[#171717] focus:ring-[#171717]/10 accent-[#171717]"
                    />
                    <span className="text-sm font-medium text-[#171717]">Enable automated cloud sync</span>
                  </label>

                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={handleCloudSyncNow}
                    disabled={syncingCloud || loading || !formData.cloud_sync_url.trim()}
                    className="shrink-0"
                  >
                    <CloudUpload className="h-4 w-4" />
                    <span>{syncNowLabel}</span>
                  </Button>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <Input
                      label="Sync Endpoint URL"
                      type="url"
                      value={formData.cloud_sync_url}
                      onChange={function (e) {
                        handleFieldChange("cloud_sync_url", e.target.value);
                      }}
                      placeholder="https://backup.example.com/upload"
                      disabled={loading}
                    />
                  </div>

                  <div>
                    <Select
                      label="Sync Interval"
                      value={formData.cloud_sync_interval}
                      onChange={function (e) {
                        handleFieldChange("cloud_sync_interval", e.target.value);
                      }}
                      disabled={loading}
                      options={[
                        { value: "OFF", label: "Off (Manual only)" },
                        { value: "HOURLY", label: "Hourly" },
                        { value: "DAILY", label: "Daily" }
                      ]}
                    />
                  </div>
                </div>

                <div className="text-2xs text-[#777777]">{cloudSyncStatusText}</div>
              </div>
            </div>
            )}
          </div>

          {/* Right Column: Receipt Customization & Thermal Printer Preview */}
          <div className="space-y-4 sm:space-y-5 lg:col-span-5">
            <div className="rounded-2xl border border-[#E9E9E9] bg-white p-4 sm:p-5">
              <div className="mb-3.5 flex items-center gap-2">
                <Receipt className="h-4 w-4 text-[#171717]" />
                <h2 className="text-base font-semibold text-[#171717]">Receipt & Thermal Printing</h2>
              </div>

              <div className="space-y-4">
                <Input
                  label="Receipt Header Note"
                  value={formData.receipt_header}
                  onChange={function (e) {
                    handleFieldChange("receipt_header", e.target.value);
                  }}
                  placeholder="e.g. Thank you for shopping with us!"
                  disabled={loading}
                />

                <Input
                  label="Receipt Footer Note"
                  value={formData.receipt_footer}
                  onChange={function (e) {
                    handleFieldChange("receipt_footer", e.target.value);
                  }}
                  placeholder="e.g. Please keep receipt for returns"
                  disabled={loading}
                />

                <div>
                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.show_cashier_on_receipt === 1}
                      onChange={function (e) {
                        let val = 0;
                        if (e.target.checked) {
                          val = 1;
                        }
                        handleFieldChange("show_cashier_on_receipt", val);
                      }}
                      disabled={loading}
                      className="h-4 w-4 rounded border-[#E9E9E9] text-[#171717] focus:ring-[#171717]/10 accent-[#171717]"
                    />
                    <span className="text-sm text-[#171717]">Print cashier name on receipt</span>
                  </label>
                </div>

                {/* Live Mini Thermal Receipt Preview */}
                <div className="pt-1">
                  <div className="rounded-xl border border-dashed border-[#E9E9E9] bg-[#EEEEED]/40 p-3.5">
                    <div className="mb-2 flex items-center justify-between text-2xs font-semibold text-[#777777] uppercase tracking-wider">
                      <span>Thermal Receipt Preview</span>
                      <Printer className="h-3.5 w-3.5" />
                    </div>
                    <div className="mx-auto max-w-[240px] rounded-lg border border-[#E9E9E9] bg-white p-3 font-mono text-3xs text-[#171717] shadow-xs">
                      <div className="border-b border-dashed border-[#E9E9E9] pb-2 text-center space-y-0.5">
                        <div className="text-xs font-bold uppercase">
                          {formData.store_name || "RETAIL MANAGEMENT SYSTEM"}
                        </div>
                        {previewTagline}
                        {previewAddress}
                        {previewContact}
                        {previewHeaderNote}
                        <div className="pt-1 font-semibold">OR #000124</div>
                        <div className="text-[#777777]">23 Nov 2026, 09:30 AM</div>
                        {previewCashier}
                      </div>

                      <div className="border-b border-dashed border-[#E9E9E9] py-2 space-y-1">
                        <div className="flex justify-between">
                          <span>Lucky Me Pancit Canton</span>
                          <span>₱18.00</span>
                        </div>
                        <div className="flex justify-between">
                          <span>Coca-Cola Mismo 290ml</span>
                          <span>₱20.00</span>
                        </div>
                      </div>

                      <div className="pt-2 space-y-0.5">
                        <div className="flex justify-between font-bold">
                          <span>TOTAL</span>
                          <span>₱38.00</span>
                        </div>
                        <div className="flex justify-between text-[#777777]">
                          <span>Cash</span>
                          <span>₱50.00</span>
                        </div>
                        <div className="flex justify-between font-semibold">
                          <span>Change</span>
                          <span>₱12.00</span>
                        </div>
                      </div>

                      {previewFooterNote}
                    </div>
                  </div>
                </div>

                {/* Hardware ESC/POS Printer */}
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
              </div>
            </div>
          </div>
        </div>
      </form>}

      <Modal
        open={isChangePinOpen}
        onClose={closeChangePinModal}
        title="Change PIN"
        size="sm"
      >
        <form onSubmit={handleChangePinSubmit} className="space-y-4">
          {pinErrorBanner}

          <Input
            label="Current PIN"
            type="password"
            inputMode="numeric"
            maxLength={8}
            autoComplete="current-password"
            placeholder="Enter current PIN"
            value={currentPin}
            onChange={function (e) {
              setPinError("");
              setCurrentPin(e.target.value.replace(/\D/g, ""));
            }}
            disabled={changingPin}
            required
          />

          <Input
            label="New PIN (4-8 digits)"
            type="password"
            inputMode="numeric"
            maxLength={8}
            autoComplete="new-password"
            placeholder="Enter new PIN"
            value={newPin}
            onChange={function (e) {
              setPinError("");
              setNewPin(e.target.value.replace(/\D/g, ""));
            }}
            disabled={changingPin}
            required
          />

          <Input
            label="Confirm New PIN"
            type="password"
            inputMode="numeric"
            maxLength={8}
            autoComplete="new-password"
            placeholder="Re-enter new PIN"
            value={confirmPin}
            onChange={function (e) {
              setPinError("");
              setConfirmPin(e.target.value.replace(/\D/g, ""));
            }}
            disabled={changingPin}
            required
          />

          <FormActions
            onCancel={closeChangePinModal}
            confirmLabel={updatePinLabel}
            submitting={changingPin}
          />
        </form>
      </Modal>
    </PageLayout>
  );
}
