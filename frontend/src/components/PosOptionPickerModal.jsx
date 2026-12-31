import { formatPeso, formatQuantityWithUnit } from "../format.js";
import { getStockLevel, STOCK_LEVELS } from "../products.js";
import { Badge } from "./Badge.jsx";
import { Button } from "./Button.jsx";
import { ErrorBanner } from "./ErrorBanner.jsx";
import { Input } from "./Input.jsx";
import { Modal } from "./Modal.jsx";

export function PosOptionPickerModal(props) {
  const pickerState = props.pickerState;
  if (!pickerState) {
    return null;
  }
  const errorBanner = props.errorBanner;
  const capabilities = props.capabilities;
  const customPesoInput = props.customPesoInput;
  const cartItems = props.cartItems;
  const selectedOptionId = props.selectedOptionId;
  const pendingSourceRect = props.pendingSourceRect;
  const setErrorBanner = props.onErrorBannerChange;
  const setPickerState = props.onPickerStateChange;
  const setCustomPesoInput = props.onCustomPesoInputChange;
  const setSelectedOptionId = props.onSelectedOptionIdChange;
  const addItemToCart = props.onAddItemToCart;
  const isPickerOptionAvailable = props.onIsPickerOptionAvailable;

  let pickerTitle = "";
  let pickerBody = null;
  if (pickerState) {
    pickerTitle = pickerState.product.product_name;
    const isPickerProductOut = getStockLevel(pickerState.product) === STOCK_LEVELS.OUT;

    let pickerStockBadge = null;
    if (isPickerProductOut) {
      pickerStockBadge = (
        <div className="flex items-center gap-2">
          <Badge tone="red">Out of Stock</Badge>
        </div>
      );
    } else {
      pickerStockBadge = (
        <div className="flex items-center justify-between rounded-xl border border-[#E9E9E9] bg-[#F5F5F4] px-3.5 py-2 text-xs text-[#777777]">
          <span>Available Stock</span>
          <span className="font-mono font-semibold text-[#171717]">
            {formatQuantityWithUnit(pickerState.product.current_stock, pickerState.product.base_unit)}
          </span>
        </div>
      );
    }

    let pickerErrorBanner = null;
    if (errorBanner) {
      pickerErrorBanner = (
        <ErrorBanner
          message={errorBanner}
          onDismiss={function dismissPickerError() {
            setErrorBanner("");
          }}
          className="mb-4"
        />
      );
    }

    let tingiForm = null;
    if (capabilities.custom_amount_sales && pickerState.product.allow_custom_amount) {
      let customAmountButtonLabel = "Add Custom Amount";
      if (isPickerProductOut) {
        customAmountButtonLabel = "Out of Stock";
      }
      tingiForm = (
        <form
          onSubmit={function submitTingi(event) {
            event.preventDefault();
            const parsed = Number(customPesoInput);
            if (!Number.isFinite(parsed) || parsed <= 0) {
              return;
            }
            let sourceRect = pendingSourceRect;
            if (event && event.target && typeof event.target.getBoundingClientRect === "function") {
              sourceRect = event.target.getBoundingClientRect();
            }
            const added = addItemToCart(pickerState.product, null, parsed, sourceRect);
            if (added) {
              setPickerState(null);
            }
          }}
          className="border-t border-[#E9E9E9] pt-4 space-y-4"
        >
          <Input
            label="Custom Peso Amount (Tingi)"
            type="number"
            step="0.01"
            min="0.01"
            disabled={isPickerProductOut}
            value={customPesoInput}
            helper="Stock is deducted proportionally based on the unit price"
            onChange={function onChange(event) {
              setCustomPesoInput(event.target.value);
              if (errorBanner) {
                setErrorBanner("");
              }
            }}
            placeholder="e.g. 10.00"
          />
          <Button type="submit" variant="primary" className="w-full" disabled={isPickerProductOut}>
            {customAmountButtonLabel}
          </Button>
        </form>
      );
    }

    const isBaseAvailable = !isPickerProductOut && isPickerOptionAvailable(pickerState.product, null, cartItems);
    let selectedOptionObj = null;
    let isSelectedOptionAvailable = false;
    if (selectedOptionId === "base") {
      isSelectedOptionAvailable = isBaseAvailable;
    } else if (selectedOptionId) {
      for (let i = 0; i < pickerState.options.length; i++) {
        if (pickerState.options[i].option_id === selectedOptionId) {
          selectedOptionObj = pickerState.options[i];
          break;
        }
      }
      if (selectedOptionObj) {
        isSelectedOptionAvailable =
          !isPickerProductOut && isPickerOptionAvailable(pickerState.product, selectedOptionObj, cartItems);
      }
    }

    function handleConfirmOption() {
      if (isPickerProductOut || !isSelectedOptionAvailable) {
        return;
      }
      const added = addItemToCart(pickerState.product, selectedOptionObj, null, pendingSourceRect);
      if (added) {
        setPickerState(null);
      }
    }

    const isBaseSelected = selectedOptionId === "base";
    let optionConfirmLabel = "Add to Cart";
    if (isPickerProductOut) {
      optionConfirmLabel = "Out of Stock";
    }
    let baseCardClass =
      "flex w-full items-center justify-between rounded-xl border px-4 py-3 text-left transition-colors ";
    let baseRadioClass = "h-4 w-4 accent-[#171717] cursor-pointer";
    if (!isBaseAvailable) {
      baseCardClass = baseCardClass + "border-[#E9E9E9] opacity-60 cursor-not-allowed";
      baseRadioClass = "h-4 w-4 accent-[#171717] cursor-not-allowed";
    } else if (isBaseSelected) {
      baseCardClass = baseCardClass + "border-[#171717] bg-[#EEEEED]/40 shadow-2xs cursor-pointer";
    } else {
      baseCardClass = baseCardClass + "border-[#E9E9E9] hover:border-[#171717] hover:bg-[#EEEEED] cursor-pointer";
    }

    let baseStockWarning = null;
    if (!isPickerProductOut && !isBaseAvailable) {
      baseStockWarning = <span className="text-xs font-medium text-rose-600">Insufficient stock</span>;
    }

    pickerBody = (
      <div className="space-y-5">
        {pickerErrorBanner}
        {pickerStockBadge}
        <div className="space-y-3">
          <div className="grid grid-cols-1 auto-rows-fr gap-2.5">
            <label
              className={baseCardClass}
              onDoubleClick={function directPickBase(event) {
                if (!isBaseAvailable) {
                  return;
                }
                let sourceRect = pendingSourceRect;
                if (event && event.currentTarget && typeof event.currentTarget.getBoundingClientRect === "function") {
                  sourceRect = event.currentTarget.getBoundingClientRect();
                }
                const added = addItemToCart(pickerState.product, null, null, sourceRect);
                if (added) {
                  setPickerState(null);
                }
              }}
            >
              <div className="flex items-center gap-3">
                <input
                  type="radio"
                  name="pos-selling-option"
                  value="base"
                  disabled={!isBaseAvailable}
                  checked={isBaseSelected}
                  onChange={function onSelectBase() {
                    setSelectedOptionId("base");
                    if (errorBanner) {
                      setErrorBanner("");
                    }
                  }}
                  className={baseRadioClass}
                />
                <span className="text-sm font-medium text-[#171717]">
                  {"1 " + pickerState.product.base_unit + " (Default)"}
                </span>
              </div>
              <div className="flex flex-col items-end shrink-0 text-right">
                {baseStockWarning}
                <span className="font-mono text-sm font-bold text-[#171717]">
                  {formatPeso(pickerState.product.selling_price)}
                </span>
              </div>
            </label>

            {pickerState.options.map(function renderOption(option) {
              const isOptionAvailable =
                !isPickerProductOut && isPickerOptionAvailable(pickerState.product, option, cartItems);
              const isOptionSelected = selectedOptionId === option.option_id;
              let optionCardClass =
                "flex w-full items-center justify-between rounded-xl border px-4 py-3 text-left transition-colors ";
              let optionRadioClass = "h-4 w-4 accent-[#171717] cursor-pointer";
              if (!isOptionAvailable) {
                optionCardClass = optionCardClass + "border-[#E9E9E9] opacity-60 cursor-not-allowed";
                optionRadioClass = "h-4 w-4 accent-[#171717] cursor-not-allowed";
              } else if (isOptionSelected) {
                optionCardClass = optionCardClass + "border-[#171717] bg-[#EEEEED]/40 shadow-2xs cursor-pointer";
              } else {
                optionCardClass = optionCardClass + "border-[#E9E9E9] hover:border-[#171717] hover:bg-[#EEEEED] cursor-pointer";
              }

              let optionStockWarning = null;
              if (!isPickerProductOut && !isOptionAvailable) {
                optionStockWarning = (
                  <span className="text-xs font-medium text-rose-600">Insufficient stock</span>
                );
              }

              return (
                <label
                  key={option.option_id}
                  className={optionCardClass}
                  onDoubleClick={function directPickOption(event) {
                    if (!isOptionAvailable) {
                      return;
                    }
                    let sourceRect = pendingSourceRect;
                    if (event && event.currentTarget && typeof event.currentTarget.getBoundingClientRect === "function") {
                      sourceRect = event.currentTarget.getBoundingClientRect();
                    }
                    const added = addItemToCart(pickerState.product, option, null, sourceRect);
                    if (added) {
                      setPickerState(null);
                    }
                  }}
                >
                  <div className="flex items-center gap-3">
                    <input
                      type="radio"
                      name="pos-selling-option"
                      value={option.option_id}
                      disabled={!isOptionAvailable}
                      checked={isOptionSelected}
                      onChange={function onSelectOption() {
                        setSelectedOptionId(option.option_id);
                        if (errorBanner) {
                          setErrorBanner("");
                        }
                      }}
                      className={optionRadioClass}
                    />
                    <div>
                      <div className="text-sm font-medium text-[#171717]">{option.option_name}</div>
                      <div className="mt-0.5 font-mono text-xs text-[#777777]">
                        {formatQuantityWithUnit(option.quantity, pickerState.product.base_unit)}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-col items-end shrink-0 text-right">
                    {optionStockWarning}
                    <span className="font-mono text-sm font-bold text-[#171717]">
                      {formatPeso(option.price)}
                    </span>
                  </div>
                </label>
              );
            })}
          </div>

          <Button
            type="button"
            variant="primary"
            className="w-full"
            disabled={isPickerProductOut || !isSelectedOptionAvailable}
            onClick={handleConfirmOption}
          >
            {optionConfirmLabel}
          </Button>
        </div>
        {tingiForm}
      </div>
    );
  }

  return (
  <Modal
    open={true}
    onClose={function closePicker() {
      setPickerState(null);
      setErrorBanner("");
    }}
    title={pickerTitle}
    size="sm"
  >
    {pickerBody}
  </Modal>
  );
}
