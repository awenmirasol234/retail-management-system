import { useEffect, useRef, useState } from "react";
import { Download, FileSpreadsheet, Loader2, Upload, X } from "lucide-react";
import { downloadFile, importProductsFile } from "../api.js";
import { exportToCsv } from "../export.js";
import { getImportFileTypeLabel, getImportStageLabel } from "../products.js";
import { Button } from "./Button.jsx";
import { ErrorBanner } from "./ErrorBanner.jsx";
import { FormActions } from "./FormActions.jsx";
import { Modal } from "./Modal.jsx";

export function InventoryImportModal(props) {
  const [importFile, setImportFile] = useState(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [importUpdateExisting, setImportUpdateExisting] = useState(false);
  const [importError, setImportError] = useState("");
  const [importSubmitting, setImportSubmitting] = useState(false);
  const [importProgress, setImportProgress] = useState(null);
  const [importResult, setImportResult] = useState(null);
  const importInFlightRef = useRef(false);

  useEffect(function resetImportStateOnOpen() {
    if (props.open) {
      setImportError("");
      setImportFile(null);
      setIsDraggingFile(false);
      setImportUpdateExisting(false);
      setImportProgress(null);
      setImportResult(null);
    }
  }, [props.open]);

  async function handleDownloadTemplateXlsx() {
    try {
      await downloadFile("/api/products/template-xlsx", "product_import_template.xlsx");
    } catch (err) {
      setImportError("Could not download Excel template: " + err.message);
    }
  }

  function handleDownloadTemplateCsv() {
    const headers = [
      { key: "product_name", label: "product_name" },
      { key: "barcode", label: "barcode" },
      { key: "category", label: "category" },
      { key: "description", label: "description" },
      { key: "image_url", label: "image_url" },
      { key: "base_unit", label: "base_unit" },
      { key: "cost_price", label: "cost_price" },
      { key: "selling_price", label: "selling_price" },
      { key: "current_stock", label: "current_stock" },
      { key: "reorder_level", label: "reorder_level" },
      { key: "allow_custom_amount", label: "allow_custom_amount" },
      { key: "is_active", label: "is_active" }
    ];

    exportToCsv("product_import_template", headers, []);
  }

  function handleSelectImportFile(file) {
    if (importSubmitting || importInFlightRef.current || !file) {
      return;
    }
    setImportFile(file);
    setImportError("");
    setImportProgress(null);
    setImportResult(null);
  }

  async function handleImportSubmit(event) {
    event.preventDefault();
    if (importInFlightRef.current || importSubmitting) {
      return;
    }
    if (!importFile) {
      setImportError("Please select an Excel (.xlsx) or CSV (.csv) file to import.");
      return;
    }
    const lowerName = importFile.name.toLowerCase();
    if (!lowerName.endsWith(".xlsx") && !lowerName.endsWith(".xls") && !lowerName.endsWith(".csv")) {
      setImportError("Only Excel (.xlsx) and CSV (.csv) files are supported for product import.");
      return;
    }
    importInFlightRef.current = true;
    setImportError("");
    setImportResult(null);
    setImportSubmitting(true);
    setImportProgress({
      stage: "reading",
      percent: 0,
      processed: 0,
      total: 0
    });
    try {
      const result = await importProductsFile(
        importFile,
        importUpdateExisting,
        function handleProgress(update) {
          setImportProgress(update);
        }
      );
      setImportProgress({
        stage: "completed",
        percent: 100,
        processed: result.imported_count,
        total: result.imported_count
      });
      setImportResult(result);
      let msg = "Successfully imported " + result.imported_count + " products.";
      if (result.created_count !== undefined && result.updated_count !== undefined) {
        msg = "Successfully imported " + result.imported_count + " products (" + result.created_count + " created, " + result.updated_count + " updated).";
      }
      await props.onImported(msg);
    } catch (err) {
      setImportProgress(null);
      setImportError(err.message);
    } finally {
      importInFlightRef.current = false;
      setImportSubmitting(false);
    }
  }

  let importFileContent = null;
  if (!importFile) {
    let dropzoneClass =
      "flex flex-col items-center justify-center gap-2.5 rounded-2xl border-2 border-dashed p-6 text-center cursor-pointer transition-all ";
    if (isDraggingFile) {
      dropzoneClass = dropzoneClass + "border-[#171717] bg-[#B9F36B]/10";
    } else {
      dropzoneClass =
        dropzoneClass +
        "border-[#E9E9E9] bg-[#F5F5F4]/50 hover:border-[#171717] hover:bg-[#F5F5F4]";
    }
    importFileContent = (
      <label
        onDragOver={function (event) {
          event.preventDefault();
          if (!importSubmitting) {
            setIsDraggingFile(true);
          }
        }}
        onDragLeave={function () {
          setIsDraggingFile(false);
        }}
        onDrop={function (event) {
          event.preventDefault();
          setIsDraggingFile(false);
          if (event.dataTransfer.files && event.dataTransfer.files[0]) {
            handleSelectImportFile(event.dataTransfer.files[0]);
          }
        }}
        className={dropzoneClass}
      >
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white border border-[#E9E9E9] shadow-2xs">
          <Upload className="h-5 w-5 text-[#171717]" />
        </div>
        <div>
          <span className="block text-xs font-semibold text-[#171717]">
            Choose spreadsheet or drag &amp; drop
          </span>
          <span className="block text-2xs text-[#777777] mt-0.5">
            Supports Excel (.xlsx) and CSV (.csv)
          </span>
        </div>
        <input
          type="file"
          accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
          disabled={importSubmitting}
          onChange={function (event) {
            if (event.target.files && event.target.files[0]) {
              handleSelectImportFile(event.target.files[0]);
            }
          }}
          className="hidden"
        />
      </label>
    );
  } else {
    const fileTypeLabel = getImportFileTypeLabel(importFile.name);
    let fileStatusText = "Ready to import";
    if (importSubmitting) {
      fileStatusText = "Processing...";
    }
    let changeLabelClass = "text-2xs font-semibold text-[#171717] hover:underline cursor-pointer px-2 py-1";
    let removeBtnClass = "flex h-7 w-7 items-center justify-center rounded-xs text-[#777777] hover:bg-rose-50 hover:text-rose-600 transition-colors cursor-pointer";
    if (importSubmitting) {
      changeLabelClass = "text-2xs font-semibold text-[#777777] pointer-events-none opacity-40 px-2 py-1";
      removeBtnClass = "flex h-7 w-7 items-center justify-center rounded-xs text-[#777777] opacity-40 pointer-events-none";
    }
    importFileContent = (
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/40 p-3.5 shadow-2xs transition-all">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100/80 border border-emerald-200 shrink-0">
            <FileSpreadsheet className="h-5 w-5 text-emerald-700" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <p className="truncate text-xs font-semibold text-[#171717]">{importFile.name}</p>
              <span className="shrink-0 rounded-md bg-white border border-emerald-200 px-1.5 py-0.5 text-3xs font-semibold text-emerald-700">
                {fileTypeLabel}
              </span>
            </div>
            <p className="text-2xs text-[#777777] font-mono mt-0.5">
              {(importFile.size / 1024).toFixed(1)} KB • {fileStatusText}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <label className={changeLabelClass}>
            <span>Change</span>
            <input
              type="file"
              accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
              disabled={importSubmitting}
              onChange={function (event) {
                if (event.target.files && event.target.files[0]) {
                  handleSelectImportFile(event.target.files[0]);
                }
              }}
              className="hidden"
            />
          </label>
          <button
            type="button"
            disabled={importSubmitting}
            onClick={function removeFile() {
              if (importSubmitting) {
                return;
              }
              setImportFile(null);
              setImportError("");
              setImportProgress(null);
              setImportResult(null);
            }}
            className={removeBtnClass}
            title="Remove file"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    );
  }

  let importConfirmLabel = "Import Products";
  if (importSubmitting) {
    importConfirmLabel = "Importing Products...";
  } else if (importError) {
    importConfirmLabel = "Retry Import";
  }

  let importResultUnit = "products";
  let importResultBreakdown = "";
  if (importResult) {
    if (importResult.imported_count === 1) {
      importResultUnit = "product";
    }
    if (
      importResult.created_count !== undefined &&
      importResult.updated_count !== undefined
    ) {
      importResultBreakdown =
        " (" +
        importResult.created_count +
        " created, " +
        importResult.updated_count +
        " updated)";
    }
  }

  return (
      <Modal
        open={props.open}
        dismissDisabled={importSubmitting}
        onClose={function closeImport() {
          if (!importSubmitting) {
            props.onClose();
          }
        }}
        title="Import Products"
        size="md"
      >
        {importResult && (
          <div className="space-y-4">
            <div className="flex flex-col items-center text-center rounded-2xl border border-emerald-200 bg-emerald-50/40 px-5 py-6">
              <div className="relative flex h-14 w-14 items-center justify-center">
                <span className="payment-ring-pulse absolute inset-0 rounded-full bg-emerald-400/30" />
                <div className="payment-pop-in flex h-14 w-14 items-center justify-center rounded-full bg-emerald-600 text-white shadow-sm">
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="h-7 w-7"
                    aria-hidden="true"
                  >
                    <path d="M5 13l4 4L19 7" className="payment-check-draw" />
                  </svg>
                </div>
              </div>
              <h3 className="payment-fade-up mt-3.5 text-sm font-semibold text-[#171717]">
                Import completed
              </h3>
              <p className="payment-fade-up mt-1 text-xs text-[#555555]">
                Successfully imported{" "}
                <strong className="font-semibold text-[#171717]">
                  {importResult.imported_count}
                </strong>{" "}
                {importResultUnit}
                {importResultBreakdown}.
              </p>
              <div className="payment-fade-up mt-4 w-full space-y-1.5 text-left">
                <div className="flex items-center justify-between text-2xs font-medium text-[#555555]">
                  <span>100%</span>
                  <span>
                    Products processed: {importResult.imported_count} /{" "}
                    {importResult.imported_count}
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-emerald-100 overflow-hidden">
                  <div className="h-full w-full rounded-full bg-emerald-600" />
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <Button
                type="button"
                variant="primary"
                onClick={function finishImport() {
                  props.onClose();
                  setImportFile(null);
                  setImportUpdateExisting(false);
                  setImportProgress(null);
                  setImportResult(null);
                }}
              >
                Done
              </Button>
            </div>
          </div>
        )}
        {!importResult && (
          <form onSubmit={handleImportSubmit} className="space-y-4">
            {importError && (
              <div className="whitespace-pre-line">
                <ErrorBanner message={importError} />
              </div>
            )}

            {/* 1. PRIMARY HERO: File Upload Dropzone / File Card */}
            <div>{importFileContent}</div>

            {/* Live Progress Indicator */}
            {importSubmitting && importProgress && (
              <div
                aria-live="polite"
                className="rounded-xl border border-[#E9E9E9] bg-[#F5F5F4]/80 p-3.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 font-medium text-[#171717]">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#171717] shrink-0" />
                    <span>{getImportStageLabel(importProgress.stage)}</span>
                  </div>
                  <span className="font-semibold text-[#171717] tabular-nums">
                    {importProgress.percent}%
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-[#E9E9E9] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#171717] transition-[width] duration-200 ease-out"
                    style={{ width: String(importProgress.percent) + "%" }}
                  />
                </div>
                {importProgress.total > 0 && (
                  <p className="text-2xs text-[#777777] tabular-nums">
                    Products processed: {importProgress.processed} / {importProgress.total}
                  </p>
                )}
              </div>
            )}

            {/* 2. SECONDARY HELPER: Starter Template & Requirements */}
            <div className="rounded-xl border border-[#E9E9E9] bg-[#F5F5F4] p-3 text-xs space-y-1.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-2xs font-medium text-[#777777]">
                  Need a starter spreadsheet?
                </span>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={importSubmitting}
                    onClick={handleDownloadTemplateXlsx}
                    className="h-6 text-2xs px-2 rounded-lg"
                    title="Download Excel template with dropdowns"
                  >
                    <Download className="h-3 w-3 mr-1" />
                    <span>Excel (.xlsx)</span>
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={importSubmitting}
                    onClick={handleDownloadTemplateCsv}
                    className="h-6 text-2xs px-2 rounded-lg"
                    title="Download plain CSV template"
                  >
                    <span>CSV</span>
                  </Button>
                </div>
              </div>
              <p className="text-3xs text-[#777777]">
                Required columns: <strong className="text-[#171717] font-medium">Product Name</strong>, <strong className="text-[#171717] font-medium">Base Unit</strong>, and <strong className="text-[#171717] font-medium">Selling Price</strong>.
              </p>
            </div>

            {/* 3. SETTINGS: Overwrite Option */}
            <div className="pt-2 border-t border-[#E9E9E9]">
              <label className="flex items-center gap-2.5 text-xs text-[#171717] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={importUpdateExisting}
                  disabled={importSubmitting}
                  onChange={function (e) {
                    setImportUpdateExisting(e.target.checked);
                  }}
                  className="h-4 w-4 rounded border-[#E9E9E9] text-[#171717] focus:ring-[#171717]/10 accent-[#171717]"
                />
                <span className="font-medium">Update existing products with matching barcodes</span>
              </label>
            </div>

            {/* 4. ACTIONS */}
            <FormActions
              onCancel={function () {
                props.onClose();
              }}
              confirmLabel={importConfirmLabel}
              submitting={importSubmitting}
              className="pt-1"
            />
          </form>
        )}
      </Modal>
  );
}
