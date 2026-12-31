import { AlertCircle, Globe, Upload } from "lucide-react";
import { resolveImageUrl } from "../api.js";
import { formatPeso, formatQuantityWithUnit } from "../format.js";
import { DEFAULT_CAPABILITIES } from "../navigation.js";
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
  const capabilities = props.capabilities || DEFAULT_CAPABILITIES;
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

  const isEditMode = Boolean(productForm.product_id);
  const showCategoryField = capabilities.catalog_extras !== false;
  const showImageField = capabilities.product_images !== false;
  const showCustomAmountField = capabilities.custom_amount_sales !== false;

  let productModalTitle = "Add Product";
  if (isEditMode) {
    productModalTitle = "Edit Product";
  }

  let stockFieldElement = null;
  if (isEditMode) {
    stockFieldElement = (
      <div className="rounded-xl border border-[#E9E9E9] bg-white px-3.5 py-2.5">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-medium text-[#777777]">Current Stock on Hand</span>
          <span className="font-mono font-semibold text-[#171717]">
            {formatQuantityWithUnit(productForm.current_stock, productForm.base_unit)}
          </span>
        </div>
        <p className="mt-1 text-2xs text-[#777777]">
          Use Stock In or Adjust Stock in Inventory to update stock quantities.
        </p>
      </div>
    );
  } else {
    stockFieldElement = (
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
        <div className="flex items-center gap-2 rounded-xl bg-white border border-[#E9E9E9] px-3.5 py-2 text-xs text-[#777777]">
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
      className="inline-flex items-center gap-1 rounded-xl bg-[#EEEEED]/80 p-1 mb-2"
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
      <div className="h-11 w-11 rounded-lg bg-[#EEEEED] flex items-center justify-center shrink-0">
        <Upload className="h-4 w-4 text-[#777777]" />
      </div>
    );
    if (imagePreviewUrl) {
      thumbnailElement = (
        <img
          src={imagePreviewUrl}
          alt="Preview"
          className="h-11 w-11 rounded-lg object-cover border border-[#E9E9E9] shrink-0"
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
      <div className="h-11 w-11 rounded-lg bg-[#EEEEED] flex items-center justify-center shrink-0">
        <Upload className="h-4 w-4 text-[#777777]" />
      </div>
    );
    if (existingSrc) {
      existingImageElement = (
        <img
          src={existingSrc}
          alt="Current product"
          className="h-11 w-11 rounded-lg object-cover border border-[#E9E9E9] shrink-0"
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
      <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[#E9E9E9] bg-white px-3.5 py-3 text-xs text-[#171717] hover:border-[#171717] hover:bg-[#EEEEED]/40 transition-colors">
        <Upload className="h-4 w-4 text-[#777777]" />
        <span className="text-[#777777]">
          Upload JPEG, PNG, or WebP <span className="text-2xs text-[#777777]/80">(max 2MB)</span>
        </span>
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
      <div className="h-11 w-11 rounded-lg bg-[#EEEEED] flex items-center justify-center shrink-0 border border-[#E9E9E9]">
        <Globe className="h-4 w-4 text-[#777777]" />
      </div>
    );

    if (imageUrlStatus === "loading") {
      thumbnailElement = (
        <div className="h-11 w-11 rounded-lg bg-[#EEEEED] flex items-center justify-center shrink-0 border border-[#E9E9E9]">
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-[#171717] border-t-transparent" />
        </div>
      );
    } else if (imageUrlStatus === "error") {
      thumbnailElement = (
        <div className="h-11 w-11 rounded-lg bg-rose-50 flex items-center justify-center shrink-0 border border-rose-200">
          <AlertCircle className="h-4 w-4 text-rose-600" />
        </div>
      );
    } else if (imageUrlStatus === "loaded") {
      thumbnailElement = (
        <img
          src={trimmedUrl}
          alt="Preview"
          className="h-11 w-11 rounded-lg object-cover border border-[#E9E9E9] shrink-0"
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
    <div className="space-y-2.5">
      <Input
        label="Image Web Address (URL)"
        type="url"
        placeholder="https://example.com/product-image.jpg"
        value={imageUrlInput}
        error={fieldErrors.image_url || imageUrlError}
        helper="Paste a direct image link (JPEG, PNG, or WebP). It will be saved locally."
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

  let imageFieldSection = null;
  if (showImageField) {
    imageFieldSection = (
      <div>
        <label className="mb-1.5 block text-xs font-medium text-[#171717]">
          Product Image <span className="text-[#777777] font-normal text-2xs">(optional)</span>
        </label>
        {imageModeSelector}
        {selectedImageModeContent}
      </div>
    );
  }

  let confirmLabel = "Add Product";
  if (isEditMode) {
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

  let customAmountToggle = null;
  if (showCustomAmountField) {
    customAmountToggle = (
      <label className="flex items-start gap-2.5 rounded-xl border border-[#E9E9E9] bg-white px-3 py-2.5 text-xs font-medium text-[#171717] cursor-pointer hover:bg-[#EEEEED]/40 transition-colors">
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
            Let cashiers sell partial amounts by peso value (e.g. ₱10 worth)
          </p>
        </div>
      </label>
    );
  }

  let activeProductToggle = null;
  if (isEditMode) {
    activeProductToggle = (
      <label className="flex items-start gap-2.5 rounded-xl border border-[#E9E9E9] bg-white px-3 py-2.5 text-xs font-medium text-[#171717] cursor-pointer hover:bg-[#EEEEED]/40 transition-colors">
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
            Uncheck to hide from POS without deleting sales history
          </p>
        </div>
      </label>
    );
  }

  let basicGridClass = "grid grid-cols-1 gap-3.5";
  if (showCategoryField) {
    basicGridClass = "grid grid-cols-1 sm:grid-cols-2 gap-3.5";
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
        <fieldset disabled={savingProduct} className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Left Column: Core Identity & Pricing */}
            <div className="lg:col-span-7 space-y-4">
              {/* Section 1: Basic Details */}
              <section className="rounded-2xl border border-[#E9E9E9] bg-[#F5F5F4]/50 p-4 space-y-3.5">
                <div className="border-b border-[#E9E9E9] pb-2">
                  <span className="block text-xs font-semibold tracking-wider text-[#171717] uppercase">
                    Basic Details
                  </span>
                  <p className="mt-0.5 text-2xs text-[#777777]">
                    What is this product called and how is it grouped?
                  </p>
                </div>

                <Input
                  label="Product Name *"
                  autoFocus={true}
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

                <div className={basicGridClass}>
                  {showCategoryField && (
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
                  )}
                  <Input
                    label="Barcode (optional)"
                    mono={true}
                    placeholder="Scan or type barcode"
                    value={productForm.barcode}
                    onChange={function onChange(event) {
                      handleProductFieldChange("barcode", event.target.value);
                    }}
                  />
                </div>
              </section>

              {/* Section 2: Pricing & Unit */}
              <section className="rounded-2xl border border-[#E9E9E9] bg-[#F5F5F4]/50 p-4 space-y-3.5">
                <div className="border-b border-[#E9E9E9] pb-2">
                  <span className="block text-xs font-semibold tracking-wider text-[#171717] uppercase">
                    Pricing &amp; Unit
                  </span>
                  <p className="mt-0.5 text-2xs text-[#777777]">
                    How 1 unit is measured and priced at checkout
                  </p>
                </div>

                <Select
                  label="Base Unit *"
                  value={productForm.base_unit}
                  error={fieldErrors.base_unit}
                  helper="How you count or weigh this item (e.g. Piece, Pack, Kilogram)"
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

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <Input
                    label="Cost Price (₱) *"
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    helper="What you pay (0 if unknown)"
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
                    helper="Price charged to customers"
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
              </section>
            </div>

            {/* Right Column: Stock Alerts & Media / Selling Options */}
            <div className="lg:col-span-5 space-y-4">
              {/* Section 3: Inventory Tracking */}
              <section className="rounded-2xl border border-[#E9E9E9] bg-[#F5F5F4]/50 p-4 space-y-3.5">
                <div className="border-b border-[#E9E9E9] pb-2">
                  <span className="block text-xs font-semibold tracking-wider text-[#171717] uppercase">
                    Inventory Tracking
                  </span>
                  <p className="mt-0.5 text-2xs text-[#777777]">
                    Stock quantity and low-stock warning threshold
                  </p>
                </div>

                {stockFieldElement}

                <Input
                  label="Reorder Level (optional)"
                  type="number"
                  step="0.0001"
                  min="0"
                  placeholder="5"
                  helper="Warn me when stock drops to or below this amount"
                  value={productForm.reorder_level}
                  error={fieldErrors.reorder_level}
                  onChange={function onChange(event) {
                    handleProductFieldChange("reorder_level", event.target.value);
                  }}
                  onBlur={function onBlur() {
                    handleProductFieldBlur("reorder_level");
                  }}
                />
              </section>

              {/* Section 4: Media & Preferences */}
              {(showImageField || showCustomAmountField || isEditMode) && (
                <section className="rounded-2xl border border-[#E9E9E9] bg-[#F5F5F4]/50 p-4 space-y-3.5">
                  <div className="border-b border-[#E9E9E9] pb-2">
                    <span className="block text-xs font-semibold tracking-wider text-[#171717] uppercase">
                      Media &amp; Preferences
                    </span>
                    <p className="mt-0.5 text-2xs text-[#777777]">
                      Optional photo and checkout selling behavior
                    </p>
                  </div>

                  {imageFieldSection}

                  <div className="space-y-2.5">
                    {customAmountToggle}
                    {activeProductToggle}
                  </div>
                </section>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E9E9E9] pt-3">
            <span className="text-2xs text-[#777777]">
              <span className="text-rose-500 font-semibold">*</span> Required fields
            </span>
            <FormActions
              onCancel={props.onClose}
              confirmLabel={confirmLabel}
              submitting={savingProduct}
              disabled={savingProduct}
              className="pt-0"
            />
          </div>
        </fieldset>
      </form>
    </Modal>
  );
}
