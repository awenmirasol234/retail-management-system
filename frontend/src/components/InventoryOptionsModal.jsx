import { formatPeso, formatQuantityWithUnit } from "../format.js";
import { Badge } from "./Badge.jsx";
import { Button } from "./Button.jsx";
import { ErrorBanner } from "./ErrorBanner.jsx";
import { Input } from "./Input.jsx";
import { Modal } from "./Modal.jsx";

export function InventoryOptionsModal(props) {
  const product = props.product;
  if (!product) {
    return null;
  }
  const productOptions = props.options;

  let optionsTitle = "Selling Options";
  if (product) {
    optionsTitle = "Options — " + product.product_name;
  }

  let optionsListContent = (
    <div className="py-6 text-center text-xs text-[#777777]">
      No extra selling options yet.
    </div>
  );
  if (productOptions.length > 0 && product) {
    optionsListContent = (
      <div className="divide-y divide-[#E9E9E9] rounded-xl border border-[#E9E9E9]">
        {productOptions.map(function renderOpt(option) {
          let inactiveBadge = null;
          let toggleActionLabel = "Disable";
          let rowTextClass = "text-sm font-medium text-[#171717]";
          if (option.is_active === false) {
            inactiveBadge = <Badge tone="neutral">Inactive</Badge>;
            toggleActionLabel = "Enable";
            rowTextClass = "text-sm font-medium text-[#777777]";
          }
          let barcodeSuffix = "";
          if (option.barcode) {
            barcodeSuffix = " · " + option.barcode;
          }
          return (
            <div key={option.option_id} className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className={rowTextClass}>{option.option_name}</span>
                  {inactiveBadge}
                </div>
                <div className="mt-0.5 font-mono text-xs text-[#777777]">
                  {formatQuantityWithUnit(option.quantity, product.base_unit)}
                  {barcodeSuffix}
                </div>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <div className="font-mono text-sm font-bold text-[#171717]">
                  {formatPeso(option.price)}
                </div>
                <button
                  type="button"
                  onClick={function toggleOpt() {
                    props.onToggleOption(option);
                  }}
                  className="text-2xs font-medium text-[#777777] hover:text-[#171717] underline cursor-pointer transition-colors"
                >
                  {toggleActionLabel}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    );
  }


  return (
  <Modal
    open={true}
    onClose={props.onClose}
    dismissDisabled={Boolean(props.saving)}
    title={optionsTitle}
  >
    <div className="space-y-5">
      <ErrorBanner message={props.errorMessage} />
      {optionsListContent}

      <form onSubmit={props.onSubmit} className="space-y-4 border-t border-[#E9E9E9] pt-4">
        <div className="text-xs font-semibold text-[#171717]">Add Selling Option</div>
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 sm:gap-4">
          <Input
            label="Option Name"
            value={props.optionName}
            onChange={function onChange(event) {
              props.onOptionNameChange(event.target.value);
            }}
            placeholder="e.g. 1 Pack (5 pcs)"
            required={true}
          />
          <Input
            label="Option Barcode"
            mono={true}
            value={props.optionBarcode}
            onChange={function onChange(event) {
              props.onOptionBarcodeChange(event.target.value);
            }}
            placeholder="Optional"
          />
        </div>
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 sm:gap-4">
          <Input
            label="Base Quantity"
            type="number"
            step="0.0001"
            min="0.0001"
            value={props.optionQty}
            onChange={function onChange(event) {
              props.onOptionQtyChange(event.target.value);
            }}
            placeholder="e.g. 5 or 0.25"
            required={true}
          />
          <Input
            label="Option Price (₱)"
            type="number"
            step="0.01"
            min="0.01"
            value={props.optionPrice}
            onChange={function onChange(event) {
              props.onOptionPriceChange(event.target.value);
            }}
            placeholder="e.g. 70.00"
            required={true}
          />
        </div>
        <Button type="submit" variant="primary" className="w-full" loading={Boolean(props.saving)} disabled={Boolean(props.saving)}>
          Add Option
        </Button>
      </form>
    </div>
  </Modal>

  
  );
}
