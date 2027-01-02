import { formatPeso, formatQuantityWithUnit } from "../format.js";
import { ErrorBanner } from "./ErrorBanner.jsx";
import { FormActions } from "./FormActions.jsx";
import { Input } from "./Input.jsx";
import { Modal } from "./Modal.jsx";
import { Select } from "./Select.jsx";

export function InventoryStockInModal(props) {
  const product = props.product;
  if (!product) {
    return null;
  }

  const unitLabel = product.base_unit;
  const title = "Add Stock — " + product.product_name;

  let multiplier = 1;
  if (props.optionId && Array.isArray(props.options)) {
    for (let i = 0; i < props.options.length; i = i + 1) {
      if (props.options[i].option_id === props.optionId) {
        const optQty = Number(props.options[i].quantity);
        if (Number.isFinite(optQty) && optQty > 0) {
          multiplier = optQty;
        }
        break;
      }
    }
  }

  const parsedQty = Number(props.qty);
  const parsedCost = Number(props.unitCost);
  const currentStock = Number(product.current_stock || 0);
  let stockPreviewElement = null;
  if (Number.isFinite(parsedQty) && parsedQty > 0) {
    const addedBaseUnits = Math.round(parsedQty * multiplier * 10000) / 10000;
    const resultingStock = Math.round((currentStock + addedBaseUnits) * 10000) / 10000;
    let totalCostRow = null;
    if (Number.isFinite(parsedCost) && parsedCost >= 0) {
      const totalCost = Math.round(addedBaseUnits * parsedCost * 100) / 100;
      totalCostRow = (
        <div className="flex items-center justify-between text-xs text-[#777777]">
          <span>Estimated Purchase Cost</span>
          <span className="font-mono font-semibold text-[#171717]">
            {formatPeso(totalCost)}
          </span>
        </div>
      );
    }

    stockPreviewElement = (
      <div className="rounded-xl border border-[#E9E9E9] bg-[#F5F5F4] p-3 space-y-1.5">
        <div className="flex items-center justify-between text-xs">
          <span className="text-[#777777]">Stock After Restock</span>
          <span className="font-mono font-semibold text-[#171717]">
            {formatQuantityWithUnit(currentStock, unitLabel) +
              " → " +
              formatQuantityWithUnit(resultingStock, unitLabel)}
          </span>
        </div>
        {totalCostRow}
      </div>
    );
  }

  return (
    <Modal
      open={true}
      onClose={props.onClose}
      dismissDisabled={props.saving}
      title={title}
      size="md"
    >
      <form onSubmit={props.onSubmit} className="space-y-4 sm:space-y-5">
        <ErrorBanner message={props.errorMessage} />
        <Select
          label="Restock Unit"
          value={props.optionId}
          onChange={function onOptChange(event) {
            props.onOptionIdChange(event.target.value);
          }}
        >
          <option value="">Base Unit (1 {unitLabel})</option>
          {props.options.map(function renderOpt(option) {
            return (
              <option key={option.option_id} value={option.option_id}>
                {option.option_name} ({formatQuantityWithUnit(option.quantity, unitLabel)})
              </option>
            );
          })}
        </Select>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 sm:gap-4">
          <Input
            label="Quantity"
            type="number"
            step="0.0001"
            min="0.0001"
            value={props.qty}
            onChange={function onQtyChange(event) {
              props.onQtyChange(event.target.value);
            }}
            required={true}
          />
          <Input
            label={"Cost / " + unitLabel + " (₱)"}
            type="number"
            step="0.01"
            min="0"
            value={props.unitCost}
            onChange={function onCostChange(event) {
              props.onUnitCostChange(event.target.value);
            }}
            required={true}
          />
        </div>

        {stockPreviewElement}

        <Select
          label="Supplier (optional)"
          value={props.supplierId}
          onChange={function onSupChange(event) {
            props.onSupplierIdChange(event.target.value);
          }}
        >
          <option value="">None</option>
          {props.suppliers.map(function renderSup(supplier) {
            return (
              <option key={supplier.supplier_id} value={supplier.supplier_id}>
                {supplier.supplier_name}
              </option>
            );
          })}
        </Select>

        <Input
          label="Reference / DR # (optional)"
          mono={true}
          value={props.reference}
          onChange={function onRefChange(event) {
            props.onReferenceChange(event.target.value);
          }}
          placeholder="e.g. DR-1042"
        />

        <FormActions
          onCancel={props.onClose}
          confirmLabel="Add Stock"
          submitting={props.saving}
          disabled={props.saving}
          cancelDisabled={props.saving}
        />
      </form>
    </Modal>
  );
}
