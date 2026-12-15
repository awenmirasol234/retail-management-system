import { AlertCircle, Globe, Upload } from "lucide-react";
import { resolveImageUrl } from "../api.js";
import { formatPeso } from "../format.js";
import { ErrorBanner } from "./ErrorBanner.jsx";
import { FormActions } from "./FormActions.jsx";
import { Input } from "./Input.jsx";
import { Modal } from "./Modal.jsx";
import { Select } from "./Select.jsx";

export function InventoryProductModal(props) {
  const productForm = props.form;
  const fieldErrors = props.fieldErrors;
  const savingProduct = props.saving;
  const units = props.units;
  const categories = props.categories;
  const modalError = props.errorMessage;
  const imageSourceMode = props.imageSourceMode;
  const imageFile = props.imageFile;
  const imagePreviewUrl = props.imagePreviewUrl;
  const existingImageUrl = props.existingImageUrl;
  const imageUrlInput = props.imageUrlInput;
  const imageUrlStatus = props.imageUrlStatus;
  const imageUrlError = props.imageUrlError;
  const handleProductFieldChange = props.onFieldChange;
  const handleProductFieldBlur = props.onFieldBlur;
  const updateProductField = props.onUpdateField;
  const handleImageFileSelection = props.onImageFileSelection;
  const handleImageUrlChange = props.onImageUrlChange;
  const setImageSourceMode = props.onImageSourceModeChange;
  const setFieldErrors = props.onFieldErrorsChange;
  const setImageFile = props.onImageFileChange;
  const setExistingImageUrl = props.onExistingImageUrlChange;
  const setImageUrlInput = props.onImageUrlInputChange;
  const setImageUrlStatus = props.onImageUrlStatusChange;
  const setImageUrlError = props.onImageUrlErrorChange;

  let productModalTitle = "Add Product";
  let initialStockField = null;
  if (!productForm.product_id) {
    initialStockField = (
      <Input
        label="Initial Stock (optional)"
        type="number"
        step="0.0001"
        min="0"
        placeholder="0"
        helper="Starting quantity on hand"
        value={productForm.current_stock}
        error={fieldErrors.current_stock}
        onChange={function onChange(event) {
          handleProductFieldChange("current_stock", event.target.value);
        }}
        onBlur={function onBlur() {
          handleProductFieldBlur("current_stock");
        }}
      />
    );
  }
  if (productForm.product_id) {
    productModalTitle = "Edit Product";
  }

  let profitPreviewElement = null;
  const costNum = Number(productForm.cost_price);
  const priceNum = Number(productForm.selling_price);
  if (
    productForm.selling_price !== "" &&
    Number.isFinite(priceNum) &&
    priceNum > 0 &&
    Number.isFinite(costNum) &&
    costNum >= 0
  ) {
    const profit = priceNum - costNum;
    let marginPercent = 0;
    if (priceNum > 0) {
      marginPercent = Math.round((profit / priceNum) * 1000) / 10;
    }

    if (profit > 0) {
      profitPreviewElement = (
        <div className="flex items-center gap-2 rounded-xl bg-[#F4FBF0] border border-[#DCF7C5] px-3.5 py-2 text-xs text-[#245913]">
          <span className="font-semibold">Est. Profit:</span>
          <span className="font-mono font-medium">+{formatPeso(profit)}</span>
          <span className="text-[#4E7E32]">({marginPercent}% margin)</span>
        </div>
      );
    } else if (profit === 0) {
      profitPreviewElement = (
        <div className="flex items-center gap-2 rounded-xl bg-[#F6F6F5] border border-[#E9E9E9] px-3.5 py-2 text-xs text-[#777777]">
          <span className="font-semibold">Est. Profit:</span>
          <span className="font-mono font-medium">₱0.00</span>
          <span>(Break-even)</span>
        </div>
      );
    } else {
      profitPreviewElement = (
        <div className="flex items-center gap-2 rounded-xl bg-[#FEF3F2] border border-[#FECDCA] px-3.5 py-2 text-xs text-[#B42318]">
          <span className="font-semibold">Selling Below Cost:</span>
          <span className="font-mono font-medium">{formatPeso(profit)}</span>
          <span>(Loss of {Math.abs(marginPercent)}%)</span>
        </div>
      );
    }
  }

  let fileModeButtonClass =
    "flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium cursor-pointer transition-colors ";
  if (imageSourceMode === "file") {
    fileModeButtonClass = fileModeButtonClass + "bg-[#171717] text-white shadow-xs font-semibold";
  } else {
    fileModeButtonClass = fileModeButtonClass + "text-[#777777] hover:text-[#171717]";
  }

  let urlModeButtonClass =
    "flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium cursor-pointer transition-colors ";
  if (imageSourceMode === "url") {
    urlModeButtonClass = urlModeButtonClass + "bg-[#171717] text-white shadow-xs font-semibold";
  } else {
    urlModeButtonClass = urlModeButtonClass + "text-[#777777] hover:text-[#171717]";
  }

  const imageModeSelector = (
    <div
      role="tablist"
      aria-label="Image source options"
      className="inline-flex items-center gap-1 rounded-xl bg-[#EEEEED]/70 p-1 mb-2.5"
    >
      <button
        type="button"
        role="tab"
        aria-selected={imageSourceMode === "file"}
        onClick={function chooseFileMode() {
          setImageSourceMode("file");
        }}
        className={fileModeButtonClass}
      >
        <Upload className="h-3.5 w-3.5" />
        <span>Upload File</span>
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={imageSourceMode === "url"}
        onClick={function chooseUrlMode() {
          setImageSourceMode("url");
        }}
        className={urlModeButtonClass}
      >
        <Globe className="h-3.5 w-3.5" />
        <span>Image URL</span>
      </button>
    </div>
  );

  let fileModeContent = null;
  if (imageFile) {
    let fileSizeLabel = "";
    if (imageFile.size) {
      const sizeKb = Math.round(imageFile.size / 1024);
      if (sizeKb > 1024) {
        fileSizeLabel = (Math.round((sizeKb / 1024) * 10) / 10) + " MB";
      } else {
        fileSizeLabel = sizeKb + " KB";
      }
    }

    let thumbnailElement = (
      <div className="h-12 w-12 rounded-xs bg-[#EEEEED] flex items-center justify-center shrink-0">
        <Upload className="h-5 w-5 text-[#777777]" />
      </div>
    );
    if (imagePreviewUrl) {
      thumbnailElement = (
        <img
          src={imagePreviewUrl}
          alt="Preview"
          className="h-12 w-12 rounded-xs object-cover border border-[#E9E9E9] shrink-0"
        />
      );
    }

    fileModeContent = (
      <div className="flex items-center justify-between gap-3 rounded-xl border border-[#E9E9E9] bg-white p-2.5">
        <div className="flex items-center gap-3 min-w-0">
          {thumbnailElement}
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-[#171717]">{imageFile.name}</p>
            {fileSizeLabel && <p className="text-2xs text-[#777777] font-mono">{fileSizeLabel}</p>}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <label className="text-2xs font-medium text-[#171717] hover:underline cursor-pointer">
            <span>Change</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleImageFileSelection}
              className="hidden"
            />
          </label>
          <button
            type="button"
            onClick={function removeImage() {
              setImageFile(null);
            }}
            className="text-2xs font-medium text-[#E0533C] hover:underline cursor-pointer"
          >
            Remove
          </button>
        </div>
      </div>
    );
  } else if (existingImageUrl) {
    const existingSrc = resolveImageUrl(existingImageUrl);
    let existingImageElement = (
      <div className="h-12 w-12 rounded-xs bg-[#EEEEED] flex items-center justify-center shrink-0">
        <Upload className="h-5 w-5 text-[#777777]" />
      </div>
    );
    if (existingSrc) {
      existingImageElement = (
        <img
          src={existingSrc}
          alt="Current product"
          className="h-12 w-12 rounded-xs object-cover border border-[#E9E9E9] shrink-0"
        />
      );
    }
    fileModeContent = (
      <div className="flex items-center justify-between gap-3 rounded-xl border border-[#E9E9E9] bg-white p-2.5">
        <div className="flex items-center gap-3 min-w-0">
          {existingImageElement}
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-[#171717]">Current Image</p>
            <p className="text-2xs text-[#777777] font-mono">Saved locally</p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <label className="text-2xs font-medium text-[#171717] hover:underline cursor-pointer">
            <span>Change</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleImageFileSelection}
              className="hidden"
            />
          </label>
          <button
            type="button"
            onClick={function removeExistingImage() {
              setExistingImageUrl(null);
              setImageFile(null);
            }}
            className="text-2xs font-medium text-[#E0533C] hover:underline cursor-pointer"
          >
            Remove
          </button>
        </div>
      </div>
    );
  } else {
    fileModeContent = (
      <label className="flex cursor-pointer items-center justify-center gap-2.5 rounded-xl border border-dashed border-[#E9E9E9] bg-[#EEEEED]/30 px-4 py-3.5 text-xs text-[#171717] hover:border-[#171717] hover:bg-[#EEEEED]/50 transition-colors">
        <Upload className="h-4 w-4 text-[#777777]" />
        <span className="text-[#777777]">Upload JPEG, PNG, or WebP <span className="text-2xs text-[#999999]">(max 2MB)</span></span>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={handleImageFileSelection}
          className="hidden"
        />
      </label>
    );
  }

  let urlPreviewCard = null;
  const trimmedUrl = imageUrlInput.trim();
  if (trimmedUrl.length > 0) {
    let thumbnailElement = (
      <div className="h-12 w-12 rounded-xs bg-[#EEEEED] flex items-center justify-center shrink-0 border border-[#E9E9E9]">
        <Globe className="h-5 w-5 text-[#777777]" />
      </div>
    );

    if (imageUrlStatus === "loading") {
      thumbnailElement = (
        <div className="h-12 w-12 rounded-xs bg-[#EEEEED] flex items-center justify-center shrink-0 border border-[#E9E9E9]">
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-[#171717] border-t-transparent" />
        </div>
      );
    } else if (imageUrlStatus === "error") {
      thumbnailElement = (
        <div className="h-12 w-12 rounded-xs bg-rose-50 flex items-center justify-center shrink-0 border border-rose-200">
          <AlertCircle className="h-5 w-5 text-rose-600" />
        </div>
      );
    } else if (imageUrlStatus === "loaded") {
      thumbnailElement = (
        <img
          src={trimmedUrl}
          alt="Preview"
          className="h-12 w-12 rounded-xs object-cover border border-[#E9E9E9] shrink-0"
        />
      );
    }

    let statusDescription = "Loading preview...";
    let statusClass = "text-[#777777]";
    if (imageUrlStatus === "loaded") {
      statusDescription = "Preview ready · Will be saved locally on submit";
      statusClass = "text-[#171717] font-medium";
    } else if (imageUrlStatus === "error") {
      statusDescription = imageUrlError || "Failed to load image";
      statusClass = "text-rose-600 font-medium";
    }

    urlPreviewCard = (
      <div className="space-y-2">
        <img
          src={trimmedUrl}
          alt=""
          aria-hidden="true"
          className="hidden"
          onLoad={function handleProbeLoad() {
            setImageUrlStatus("loaded");
            setImageUrlError("");
          }}
          onError={function handleProbeError() {
            setImageUrlStatus("error");
            setImageUrlError("Unable to load image. Please check the URL or try another link.");
          }}
        />

        <div className="flex items-center justify-between gap-3 rounded-xl border border-[#E9E9E9] bg-white p-2.5">
          <div className="flex items-center gap-3 min-w-0">
            {thumbnailElement}
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-[#171717]">{trimmedUrl}</p>
              <p className={"text-2xs truncate " + statusClass}>{statusDescription}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={function clearUrl() {
                setImageUrlInput("");
                setImageUrlStatus("idle");
                setImageUrlError("");
                setFieldErrors(function (prev) {
                  const next = Object.assign({}, prev);
                  delete next.image_url;
                  return next;
                });
              }}
              className="text-2xs font-medium text-[#E0533C] hover:underline cursor-pointer"
            >
              Clear
            </button>
          </div>
        </div>
      </div>
    );
  }

  const urlModeContent = (
    <div className="space-y-3">
      <Input
        label="Image Web Address (URL)"
        type="url"
        placeholder="https://example.com/product-image.jpg"
        value={imageUrlInput}
        error={fieldErrors.image_url || imageUrlError}
        helper="Paste a direct image link (JPEG, PNG, or WebP). It will be saved locally on your POS."
        onChange={function onUrlChange(event) {
          handleImageUrlChange(event.target.value);
        }}
        autoComplete="off"
      />
      {urlPreviewCard}
    </div>
  );

  let selectedImageModeContent = urlModeContent;
  if (imageSourceMode === "file") {
    selectedImageModeContent = fileModeContent;
  }

  let imagePreviewSection = (
    <div>
      {imageModeSelector}
      {selectedImageModeContent}
    </div>
  );

  let confirmLabel = "Add Product";
  if (productForm.product_id) {
    if (savingProduct) {
      confirmLabel = "Saving Changes...";
    } else {
      confirmLabel = "Save Changes";
    }
  } else {
    if (savingProduct) {
      confirmLabel = "Adding Product...";
    } else {
      confirmLabel = "Add Product";
    }
  }

  const unitOptions = [];
  for (let unitIdx = 0; unitIdx < units.length; unitIdx = unitIdx + 1) {
    unitOptions.push(units[unitIdx]);
  }
  if (productForm.base_unit && !unitOptions.includes(productForm.base_unit)) {
    unitOptions.unshift(productForm.base_unit);
  }

  let activeProductToggle = null;
  if (productForm.product_id) {
    activeProductToggle = (
      <label className="flex items-start gap-2.5 py-1.5 text-xs font-medium text-[#171717] cursor-pointer">
        <input
          type="checkbox"
          checked={Boolean(productForm.is_active)}
          onChange={function onActiveCheck(event) {
            updateProductField("is_active", event.target.checked);
          }}
          className="mt-0.5 h-4 w-4 rounded border-[#E9E9E9] text-[#171717] focus:ring-[#171717]/10 accent-[#171717]"
        />
        <div>
          <span>Active product (available on POS screen)</span>
          <p className="text-2xs font-normal text-[#777777] mt-0.5">
            Uncheck to archive or hide from sales without deleting history
          </p>
        </div>
      </label>
    );
  }

  return (
  <Modal
    open={props.open}
    dismissDisabled={savingProduct}
    size="3xl"
    onClose={props.onClose}
    title={productModalTitle}
  >
    <form onSubmit={props.onSubmit}>
      <ErrorBanner message={modalError} className="mb-4" />
      <fieldset disabled={savingProduct} className="space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Column: Core Product Details */}
          <div className="lg:col-span-7 space-y-6">
            {/* Section 1: Basic Details */}
        <div>
          <div className="border-b border-[#E9E9E9] pb-1.5 mb-3">
            <span className="text-2xs font-semibold tracking-wider text-[#777777] uppercase">
              Basic Details
            </span>
          </div>
          <div className="space-y-4">
            <Input
              label="Product Name *"
              placeholder="e.g., San Miguel Pale Pilsen 330ml"
              value={productForm.product_name}
              error={fieldErrors.product_name}
              onChange={function onChange(event) {
                handleProductFieldChange("product_name", event.target.value);
              }}
              onBlur={function onBlur() {
                handleProductFieldBlur("product_name");
              }}
              required={true}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Select
                label="Category (optional)"
                value={productForm.category_id}
                onChange={function onChange(event) {
                  handleProductFieldChange("category_id", event.target.value);
                }}
              >
                <option value="">Uncategorized</option>
                {categories.map(function renderCatOption(category) {
                  return (
                    <option key={category.category_id} value={category.category_id}>
                      {category.category_name}
                    </option>
                  );
                })}
              </Select>
              <Input
                label="Barcode (optional)"
                mono={true}
                placeholder="Scan or enter barcode"
                value={productForm.barcode}
                onChange={function onChange(event) {
                  handleProductFieldChange("barcode", event.target.value);
                }}
              />
            </div>
          </div>
        </div>

        {/* Section 2: Pricing & Unit */}
        <div>
          <div className="border-b border-[#E9E9E9] pb-1.5 mb-3">
            <span className="text-2xs font-semibold tracking-wider text-[#777777] uppercase">
              Pricing & Unit
            </span>
          </div>
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Select
                label="Base Unit *"
                value={productForm.base_unit}
                error={fieldErrors.base_unit}
                onChange={function onChange(event) {
                  handleProductFieldChange("base_unit", event.target.value);
                }}
                required={true}
              >
                {unitOptions.map(function renderUnitOption(unitName) {
                  return (
                    <option key={unitName} value={unitName}>
                      {unitName}
                    </option>
                  );
                })}
              </Select>
              <Input
                label="Cost Price (₱) *"
                type="number"
                step="0.01"
                min="0"
                placeholder="0.00"
                value={productForm.cost_price}
                error={fieldErrors.cost_price}
                onChange={function onChange(event) {
                  handleProductFieldChange("cost_price", event.target.value);
                }}
                onBlur={function onBlur() {
                  handleProductFieldBlur("cost_price");
                }}
                required={true}
              />
              <Input
                label="Selling Price (₱) *"
                type="number"
                step="0.01"
                min="0.01"
                placeholder="0.00"
                value={productForm.selling_price}
                error={fieldErrors.selling_price}
                onChange={function onChange(event) {
                  handleProductFieldChange("selling_price", event.target.value);
                }}
                onBlur={function onBlur() {
                  handleProductFieldBlur("selling_price");
                }}
                required={true}
              />
            </div>
            {profitPreviewElement}
          </div>
        </div>

        {/* Section 3: Inventory & Stock Tracking */}
        <div>
          <div className="border-b border-[#E9E9E9] pb-1.5 mb-3">
            <span className="text-2xs font-semibold tracking-wider text-[#777777] uppercase">
              Inventory Tracking
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {initialStockField}
            <Input
              label="Reorder Level (optional)"
              type="number"
              step="0.0001"
              min="0"
              placeholder="5"
              helper="Alerts when stock reaches this level"
              value={productForm.reorder_level}
              error={fieldErrors.reorder_level}
              onChange={function onChange(event) {
                handleProductFieldChange("reorder_level", event.target.value);
              }}
              onBlur={function onBlur() {
                handleProductFieldBlur("reorder_level");
              }}
            />
          </div>
        </div>

          </div>

          {/* Right Column: Media & Preferences */}
          <div className="lg:col-span-5 space-y-6">
            {/* Section 4: Media & Preferences */}
        <div>
          <div className="border-b border-[#E9E9E9] pb-1.5 mb-3">
            <span className="text-2xs font-semibold tracking-wider text-[#777777] uppercase">
              Media & Preferences
            </span>
          </div>
          <div className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#171717]">
                Product Image <span className="text-[#777777] font-normal text-2xs">(optional)</span>
              </label>
              {imagePreviewSection}
            </div>

            <div className="pt-1">
              <label className="flex items-start gap-2.5 py-1 text-xs font-medium text-[#171717] cursor-pointer">
                <input
                  type="checkbox"
                  checked={productForm.allow_custom_amount}
                  onChange={function onCheck(event) {
                    updateProductField("allow_custom_amount", event.target.checked);
                  }}
                  className="mt-0.5 h-4 w-4 rounded border-[#E9E9E9] text-[#171717] focus:ring-[#171717]/10 accent-[#171717]"
                />
                <div>
                  <span>Allow custom peso amount ("Tingi")</span>
                  <p className="text-2xs font-normal text-[#777777] mt-0.5">
                    Permits selling partial or arbitrary peso amounts at checkout
                  </p>
                </div>
              </label>

              {activeProductToggle}
            </div>
          </div>
        </div>

          </div>
        </div>

        <div className="pt-2 border-t border-[#E9E9E9]">
          <FormActions
          onCancel={function cancel() {
            setProductModalOpen(false);
            setFieldErrors({});
            setTouchedFields({});
          }}
          confirmLabel={confirmLabel}
          disabled={savingProduct}
        />
      </div>
    </fieldset>
    </form>
  </Modal>
  );
}
